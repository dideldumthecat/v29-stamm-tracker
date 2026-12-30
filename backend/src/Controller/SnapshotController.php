<?php

namespace App\Controller;

use App\Entity\User;
use App\EventListener\AuthenticateListener;
use App\Snapshot\SnapshotBuilder;
use App\User\UserGroups;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Snapshot in frontend/shared/contract.ts, for the app and, as /api/insights/snapshot, for the administration.
 * The app's answer is the same for every user except `hidden_attribute_ids`, which depends on the user's group.
 */
final class SnapshotController extends AbstractController
{
    public function __construct(private readonly SnapshotBuilder $snapshots)
    {
    }

    #[Route('/api/snapshot', methods: ['GET'])]
    public function app(User $user, UserGroups $groups): JsonResponse
    {
        return $this->json($this->snapshots->build($groups->hiddenAttributeIds($user), byGroup: false));
    }

    /** The administration shows every attribute. Who may call /api/insights/ is decided in AuthenticateListener. */
    #[Route('/api/insights/snapshot', methods: ['GET'])]
    public function insights(Request $request): JsonResponse
    {
        return $this->json($this->snapshots->build([], byGroup: !AuthenticateListener::isAdministrator($request)));
    }
}
