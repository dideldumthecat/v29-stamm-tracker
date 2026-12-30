<?php

namespace App\Controller;

use App\Api\SignInDenied;
use App\Entity\User;
use App\User\Invites;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\Routing\Attribute\Route;

final class SessionController extends AbstractController
{
    public const COOKIE = 'v29_token';
    private const COOKIE_PATH = '/api';

    #[Route('/api/session', methods: ['POST'])]
    public function __invoke(Request $request, EntityManagerInterface $em, SignInDenied $denied): Response
    {
        $token = $request->toArray()['token'] ?? null;
        if (!\is_string($token) || '' === $token) {
            throw new BadRequestHttpException('token must be a non-empty string.');
        }
        $token = User::normalizeToken($token);
        $user = Invites::owner($em, $token);
        if (!$user || $user->revokedAt) {
            return $denied($request, $user, true);
        }

        // For the request log, which otherwise only knows users from the cookie.
        $request->attributes->set('user', $user);
        $response = $this->json(['user' => ['id' => $user->id->toRfc4122(), 'name' => $user->name]]);
        // The token itself, no PHP session: session garbage collection on shared hosting would log people out
        // in the forest. Revoking the user ends access, since every request checks the token again.
        $response->headers->setCookie(Cookie::create(self::COOKIE, $token)
            ->withExpires(new \DateTimeImmutable('+5 years'))
            ->withPath(self::COOKIE_PATH)
            ->withSecure()
            ->withHttpOnly()
            ->withSameSite(Cookie::SAMESITE_STRICT));

        return $response;
    }

    /**
     * Tells the administration who is signed in and whether the read-only pages are open to visitors (SessionStateResponse
     * in frontend/admin/src/api/contract.ts). Always 200, so that a visitor without sign-in causes no failed request.
     */
    #[Route('/api/session', methods: ['GET'])]
    public function state(
        Request $request,
        EntityManagerInterface $em,
        #[Autowire(env: 'bool:INSIGHTS_PUBLIC')]
        bool $insightsPublic,
    ): Response {
        $token = $request->cookies->getString(self::COOKIE);
        $user = '' === $token ? null : Invites::owner($em, $token);
        if ($user?->revokedAt || !$user?->role->canAdminister()) {
            $user = null;
        }
        // For the request log, as above.
        $request->attributes->set('user', $user);
        $response = $this->json(['user' => $user ? ['id' => $user->id->toRfc4122(), 'name' => $user->name, 'role' => $user->role->value] : null, 'insights_public' => $insightsPublic]);
        $response->headers->set('Cache-Control', 'no-store');

        return $response;
    }

    /** Public like the sign-in: whoever has no valid cookie anymore can still end the session in the browser. */
    #[Route('/api/session', methods: ['DELETE'])]
    public function signOut(): Response
    {
        // Path and attributes as when setting, otherwise the browser keeps the cookie.
        $response = new Response(status: Response::HTTP_NO_CONTENT);
        $response->headers->clearCookie(self::COOKIE, self::COOKIE_PATH, null, true, true, Cookie::SAMESITE_STRICT);

        return $response;
    }
}
