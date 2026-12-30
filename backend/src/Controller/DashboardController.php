<?php

namespace App\Controller;

use App\EventListener\AuthenticateListener;
use App\KeyFigures\Dashboard;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

/** DashboardResponse in frontend/admin/src/api/contract.ts. Who may call /api/insights/ is decided in AuthenticateListener. */
final class DashboardController extends AbstractController
{
    #[Route('/api/insights/dashboard', methods: ['GET'])]
    public function __invoke(Request $request, Dashboard $dashboard): JsonResponse
    {
        return $this->json($dashboard->build(withAlerts: AuthenticateListener::isAdministrator($request)));
    }
}
