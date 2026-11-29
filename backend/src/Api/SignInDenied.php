<?php

namespace App\Api;

use App\Controller\ApiErrorController;
use App\Entity\User;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * The 401 for a missing, unknown or revoked invite code (cookie or sign-in). A normal case, not an error: the answer is built
 * here instead of thrown (no exception, so no stack trace in the log) and the request line (RequestLogListener) carries the
 * reason: no_cookie, unknown_token or revoked_token (with the user). Neither the token nor its hash is ever logged.
 */
final class SignInDenied
{
    /** Request attribute with the reason, for the request line. */
    public const REASON = 'auth_denied_reason';

    public function __construct(private readonly ApiErrorController $errors)
    {
    }

    /**
     * @param User|null $user     whoever the token belongs to, revoked or not; null if no user has it
     * @param bool      $hadToken whether a token was sent at all
     */
    public function __invoke(Request $request, ?User $user, bool $hadToken): Response
    {
        // The revoked user is named in the log; no controller runs after this answer.
        $request->attributes->set('user', $user);
        $request->attributes->set(self::REASON, !$hadToken ? 'no_cookie' : ($user ? 'revoked_token' : 'unknown_token'));

        return ($this->errors)($request, new HttpException(401, 'Unknown or revoked invite link.'));
    }
}
