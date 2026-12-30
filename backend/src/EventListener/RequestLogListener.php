<?php

namespace App\EventListener;

use App\Api\SignInDenied;
use App\Entity\User;
use Monolog\Attribute\WithMonologChannel;
use Psr\Log\LoggerInterface;
use Psr\Log\LogLevel;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Event\TerminateEvent;

/**
 * One line per /api request, written after the response, so it also covers errors and answers Symfony produces itself.
 * Own channel: prod.log leaves out Symfony's "request" channel below notice (see monolog.yaml), where the router logs "Matched route".
 * Deliberately left out: IP address, cookies, query string, request and response bodies.
 */
#[AsEventListener]
#[WithMonologChannel('api_request')]
final class RequestLogListener
{
    public function __construct(private readonly LoggerInterface $logger)
    {
    }

    public function __invoke(TerminateEvent $event): void
    {
        $request = $event->getRequest();
        $response = $event->getResponse();
        $path = $request->getPathInfo();
        // Decoded to decide, as the router does; the line keeps the path as it was sent.
        if (!str_starts_with(rawurldecode($path), '/api/')) {
            return;
        }

        $user = $request->attributes->get('user');
        $duration = (int) round((microtime(true) - (float) $request->server->get('REQUEST_TIME_FLOAT', microtime(true))) * 1000);
        $reason = $request->attributes->get(SignInDenied::REASON);
        // A refused sign-in is a warning (expected, but worth finding); everything else stays info.
        $this->logger->log(null === $reason ? LogLevel::INFO : LogLevel::WARNING, \sprintf('%s %s %d (%d ms)', $request->getMethod(), $path, $response->getStatusCode(), $duration), [
            'method' => $request->getMethod(),
            'path' => $path,
            'status' => $response->getStatusCode(),
            'duration_ms' => $duration,
            'request_bytes' => $request->headers->has('Content-Length') ? (int) $request->headers->get('Content-Length') : null,
            'response_bytes' => $response->headers->has('Content-Length') ? (int) $response->headers->get('Content-Length')
                : ($response instanceof BinaryFileResponse ? $response->getFile()->getSize() : (false === $response->getContent() ? null : \strlen($response->getContent()))),
            'user_id' => $user instanceof User ? $user->id->toRfc4122() : null,
            'user_name' => $user instanceof User ? $user->name : null,
            'user_agent' => mb_substr((string) $request->headers->get('User-Agent'), 0, 120),
            'app_build' => $request->headers->get('X-App-Build'),
            // Ties the line to a failed request in client.log; without the header (old app versions) null, anything but a plain id too.
            'request_id' => preg_match('/^[A-Za-z0-9-]{1,64}$/', (string) $request->headers->get('X-Request-Id')) ? $request->headers->get('X-Request-Id') : null,
            'reason' => $reason,
            // At /api/sync the state before the upload. Diagnostics only, nothing evaluates them.
            'pending_entries' => $this->count($request, 'X-Pending-Entries'),
            'pending_events' => $this->count($request, 'X-Pending-Events'),
            'pending_photos' => $this->count($request, 'X-Pending-Photos'),
        ]);
    }

    private function count(Request $request, string $header): ?int
    {
        $value = filter_var($request->headers->get($header), \FILTER_VALIDATE_INT, ['options' => ['min_range' => 0]]);

        return false === $value ? null : $value;
    }
}
