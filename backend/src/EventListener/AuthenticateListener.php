<?php

namespace App\EventListener;

use App\Api\SignInDenied;
use App\Controller\SessionController;
use App\Entity\User;
use App\User\Invites;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Event\RequestEvent;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * Every /api endpoint except ping and session needs the token cookie. The user lands in the request
 * attribute "user", so a controller gets it simply as a `User $user` argument. Everything below /api/admin/
 * additionally needs the admin or superadmin role, so the endpoints there do not check it themselves.
 *
 * The read-only endpoints below /api/insights/ follow the same rule as /api/admin/ while the feature switch INSIGHTS_PUBLIC is off.
 * With the switch on, they and the photo downloads are open to everybody; a controller below /api/insights/ then asks
 * `isAdministrator()` and gives everybody else the visitor view, without personal names.
 */
#[AsEventListener]
final class AuthenticateListener
{
    private const PUBLIC_PATHS = ['/api/ping', '/api/session'];

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly SignInDenied $denied,
        #[Autowire(env: 'bool:INSIGHTS_PUBLIC')]
        private readonly bool $insightsPublic,
    ) {
    }

    /** Whether this listener has confirmed an administrator for the request. */
    public static function isAdministrator(Request $request): bool
    {
        $user = $request->attributes->get('user');

        return $user instanceof User && $user->role->canAdminister();
    }

    public function __invoke(RequestEvent $event): void
    {
        $request = $event->getRequest();
        // Decoded once, as the router does before it matches.
        $path = rawurldecode($request->getPathInfo());
        if (!$event->isMainRequest() || !str_starts_with($path, '/api/') || \in_array($path, self::PUBLIC_PATHS, true)) {
            return;
        }

        $insights = str_starts_with($path, '/api/insights/');
        $open = $this->insightsPublic && ($insights || ($request->isMethodCacheable() && str_starts_with($path, '/api/photos/')));
        $token = $request->cookies->getString(SessionController::COOKIE);
        $user = '' === $token ? null : Invites::owner($this->em, $token);
        if (!$user || $user->revokedAt) {
            if (!$open) {
                $event->setResponse(($this->denied)($request, $user, '' !== $token));
            }

            return;
        }
        if (!$open && ($insights || str_starts_with($path, '/api/admin/')) && !$user->role->canAdminister()) {
            throw new HttpException(403, 'This invite link has no access to the administration.');
        }
        $request->attributes->set('user', $user);
    }
}
