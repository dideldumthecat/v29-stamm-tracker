<?php

namespace App\Controller;

use App\Api\Timestamp;
use App\Entity\Photo;
use App\Entity\User;
use App\Photo\PhotoMover;
use App\Photo\PhotoStorage;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\ResponseHeaderBag;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/**
 * POST /api/photos and GET /api/photos/{id} in frontend/shared/contract.ts. Independent of the event sync:
 * neither the item nor the event that references the photo has to exist yet.
 * Replacing and deleting below /api/admin/photos/ is in frontend/admin/src/api/contract.ts.
 */
final class PhotoController extends AbstractController
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly PhotoStorage $storage,
        private readonly LoggerInterface $logger,
    ) {
    }

    #[Route('/api/photos', methods: ['POST'])]
    public function upload(Request $request, User $user): JsonResponse
    {
        $fields = $request->request;
        $id = $this->uuid($fields->get('id'), 'id');
        $timberItemId = $this->uuid($fields->get('timber_item_id'), 'timber_item_id');
        $takenAt = Timestamp::parse($fields->get('taken_at')) ?? throw new BadRequestHttpException('taken_at must be an ISO 8601 timestamp.');

        try {
            $file = $this->sentFile($request);

            // A repeated upload (retry after a lost response) changes nothing.
            if ($this->em->find(Photo::class, $id)) {
                $this->logger->info('Photo already stored', ['photo_id' => $id->toRfc4122(), 'bytes' => $file->getSize()]);

                return $this->json(['id' => $id->toRfc4122()]);
            }

            $this->assertJpeg($file);
            $this->storage->store($id, $file->getPathname());
            try {
                $this->em->persist(new Photo($id, $timberItemId, $user, $file->getSize(), hash_file('sha256', $file->getPathname()), $takenAt));
                $this->em->flush();
            } catch (UniqueConstraintViolationException) {
                // Two uploads of the same id at once: the other one won, the file is identical.
            }
        } catch (HttpException $e) {
            $this->logger->warning('Photo rejected: '.$e->getMessage(), ['photo_id' => $id->toRfc4122(), 'bytes' => $request->server->getInt('CONTENT_LENGTH'), 'status' => $e->getStatusCode()]);
            throw $e;
        }

        $this->logger->info('Photo stored', ['photo_id' => $id->toRfc4122(), 'bytes' => $file->getSize()]);

        return $this->json(['id' => $id->toRfc4122()], Response::HTTP_CREATED);
    }

    #[Route('/api/photos/{id}', requirements: ['id' => '[0-9a-fA-F-]{36}'], methods: ['GET'])]
    public function show(string $id, Request $request): BinaryFileResponse
    {
        $file = Uuid::isValid($id) ? $this->storage->path(Uuid::fromString($id)) : null;
        if (!$file || !is_file($file)) {
            // Also while only the event has arrived and the upload is still on its way.
            throw new NotFoundHttpException('Unknown photo.');
        }

        // An administrator can replace or delete the file: the browser asks every time and gets a 304 while it is unchanged.
        $response = (new BinaryFileResponse($file, contentDisposition: ResponseHeaderBag::DISPOSITION_INLINE, autoEtag: true))
            ->setPrivate();
        $response->headers->addCacheControlDirective('no-cache');
        // Only JPEGs are stored, but the check is on the first bytes; nosniff keeps the browser from guessing otherwise.
        $response->headers->set('Content-Type', 'image/jpeg');
        $response->isNotModified($request);

        return $response;
    }

    #[Route('/api/admin/photos/{id}', requirements: ['id' => '[0-9a-fA-F-]{36}'], methods: ['POST'])]
    public function replace(string $id, Request $request, User $user): Response
    {
        $photoId = $this->storedPhoto($id);
        $file = $this->sentFile($request);
        $this->assertJpeg($file);
        $this->storage->store($photoId, $file->getPathname());
        $this->logger->info('Photo replaced', ['photo_id' => $photoId->toRfc4122(), 'user_id' => $user->id->toRfc4122(), 'bytes' => $file->getSize()]);

        return new Response(status: Response::HTTP_NO_CONTENT);
    }

    /** The photos row and the events stay, so a repeated upload from a device does not bring the file back. */
    #[Route('/api/admin/photos/{id}', requirements: ['id' => '[0-9a-fA-F-]{36}'], methods: ['DELETE'])]
    public function delete(string $id, User $user, PhotoMover $mover): Response
    {
        $photoId = $this->storedPhoto($id);
        $mover->remove($photoId, $user);
        $this->storage->remove($photoId);
        $this->logger->info('Photo deleted', ['photo_id' => $photoId->toRfc4122(), 'user_id' => $user->id->toRfc4122()]);

        return new Response(status: Response::HTTP_NO_CONTENT);
    }

    /** An uploaded photo whose file has not been deleted; 404 for everything else. */
    private function storedPhoto(string $id): Uuid
    {
        $photoId = Uuid::isValid($id) ? Uuid::fromString($id) : null;
        if (!$photoId || !$this->em->find(Photo::class, $photoId) || !is_file($this->storage->path($photoId))) {
            throw new NotFoundHttpException('Unknown photo.');
        }

        return $photoId;
    }

    private function sentFile(Request $request): UploadedFile
    {
        $file = $request->files->get('file');
        // Over post_max_size PHP drops the whole body, so no field and no file arrive.
        if (!$file && $request->server->getInt('CONTENT_LENGTH') > ini_parse_quantity(ini_get('post_max_size') ?: '0')) {
            throw new HttpException(413, 'The upload exceeds post_max_size.');
        }

        return $file instanceof UploadedFile ? $file : throw new BadRequestHttpException('file is missing.');
    }

    private function assertJpeg(UploadedFile $file): void
    {
        if (\in_array($file->getError(), [\UPLOAD_ERR_INI_SIZE, \UPLOAD_ERR_FORM_SIZE], true) || $file->getSize() > PhotoStorage::MAX_BYTES) {
            throw new HttpException(413, 'A photo may be 10 MB at most.');
        }
        if (!$file->isValid()) {
            throw new BadRequestHttpException('The file could not be uploaded.');
        }
        if (!$this->storage->isJpeg($file->getPathname())) {
            throw new HttpException(415, 'The file is not a JPEG.');
        }
    }

    private function uuid(mixed $value, string $field): Uuid
    {
        return \is_string($value) && Uuid::isValid($value) ? Uuid::fromString($value) : throw new BadRequestHttpException($field.' must be a UUID.');
    }
}
