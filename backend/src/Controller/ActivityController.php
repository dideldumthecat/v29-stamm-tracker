<?php

namespace App\Controller;

use App\Activity\ActivityLog;
use App\EventListener\AuthenticateListener;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\Routing\Attribute\Route;

/** ActivityResponse in frontend/admin/src/api/contract.ts. Who may call /api/insights/ is decided in AuthenticateListener. */
final class ActivityController extends AbstractController
{
    #[Route('/api/insights/activity', methods: ['GET'])]
    public function __invoke(Request $request, ActivityLog $log): JsonResponse
    {
        $query = static fn (string $name): ?string => '' === ($value = trim($request->query->getString($name))) ? null : $value;

        try {
            return $this->json($log->page($query('from'), $query('to'), $query('user'), $query('tags'), $query('before'), byGroup: !AuthenticateListener::isAdministrator($request)));
        } catch (\InvalidArgumentException $e) {
            throw new BadRequestHttpException($e->getMessage(), $e);
        }
    }
}
