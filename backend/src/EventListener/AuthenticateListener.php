<?php

namespace App\EventListener;

use App\Controller\ApiErrorController;
use App\Controller\SessionController;
use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpKernel\Event\RequestEvent;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * Every /api endpoint except ping and session needs the token cookie. The user lands in the request
 * attribute "user", so a controller gets it simply as a `User $user` argument. Everything below /api/admin/
 * additionally needs the admin or superadmin role, so the endpoints there do not check it themselves.
 *
 * A missing sign-in is an expected case, not an error: the answer is built here (no exception, so no stack trace in the log)
 * and the request line (RequestLogListener) carries the reason: no_cookie, unknown_token or revoked_token (with the user).
 * Neither the token nor its hash is ever logged.
 */
#[AsEventListener]
final class AuthenticateListener
{
    /** Request attribute with the reason of a 401 for the request line. */
    public const DENIED_REASON = 'auth_denied_reason';

    private const PUBLIC_PATHS = ['/api/ping', '/api/session'];

    public function __construct(private readonly EntityManagerInterface $em, private readonly ApiErrorController $errors)
    {
    }

    public function __invoke(RequestEvent $event): void
    {
        $request = $event->getRequest();
        $path = $request->getPathInfo();
        if (!$event->isMainRequest() || !str_starts_with($path, '/api/') || \in_array($path, self::PUBLIC_PATHS, true)) {
            return;
        }

        $token = $request->cookies->getString(SessionController::COOKIE);
        $user = '' === $token ? null : $this->em->getRepository(User::class)->findOneBy(['tokenHash' => User::hashToken(User::normalizeToken($token))]);
        if (!$user || $user->revokedAt) {
            // The revoked user is named in the log; no controller runs after this answer.
            $request->attributes->set('user', $user);
            $request->attributes->set(self::DENIED_REASON, '' === $token ? 'no_cookie' : ($user ? 'revoked_token' : 'unknown_token'));
            $event->setResponse(($this->errors)($request, new HttpException(401, 'Unknown or revoked invite link.')));

            return;
        }
        if (str_starts_with($path, '/api/admin/') && !$user->role->canAdminister()) {
            throw new HttpException(403, 'This invite link has no access to the administration.');
        }
        $request->attributes->set('user', $user);
    }
}
