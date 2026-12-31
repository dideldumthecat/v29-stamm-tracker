<?php

namespace App\EventListener;

use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpKernel\Event\ResponseEvent;

/**
 * Sets the security headers on responses from PHP, error responses included: on IONOS, Apache's mod_headers does not
 * reach them. public/.htaccess sets the same values on everything else and drops these where it does apply (DDEV),
 * so each header appears once. SecurityHeadersTest keeps both lists equal.
 * Runs after ErrorListener (-128), which removes the CSP from error responses in debug mode.
 */
#[AsEventListener(priority: -200)]
final class SecurityHeadersListener
{
    private const HEADERS = [
        'X-Robots-Tag' => 'noindex, nofollow',
        'Content-Security-Policy' => "default-src 'self'; img-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
        'Strict-Transport-Security' => 'max-age=2592000',
        'Referrer-Policy' => 'same-origin',
        'X-Content-Type-Options' => 'nosniff',
    ];

    public function __invoke(ResponseEvent $event): void
    {
        if ($event->isMainRequest()) {
            $event->getResponse()->headers->add(self::HEADERS);
        }
    }
}
