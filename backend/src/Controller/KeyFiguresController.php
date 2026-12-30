<?php

namespace App\Controller;

use App\KeyFigures\ItemKeyFigures;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/** KeyFiguresResponse in frontend/admin/src/api/contract.ts. Who may call /api/insights/ is decided in AuthenticateListener. */
final class KeyFiguresController extends AbstractController
{
    #[Route('/api/insights/timber-items/{id}/key-figures', methods: ['GET'])]
    public function __invoke(string $id, ItemKeyFigures $itemKeyFigures): JsonResponse
    {
        $figures = Uuid::isValid($id) ? $itemKeyFigures->of(Uuid::fromString($id)) : null;

        return $figures ? $this->json(['figures' => $figures]) : throw new NotFoundHttpException('No such stem or beam.');
    }
}
