<?php

namespace App\EventListener;

use Symfony\Component\Cache\Adapter\FilesystemAdapter;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Event\RequestEvent;
use Symfony\Component\HttpKernel\Event\ResponseEvent;
use Symfony\Component\HttpKernel\Exception\TooManyRequestsHttpException;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Contracts\Cache\ItemInterface;

/**
 * Rate limit and response cache for visitors below /api/insights/, that is everybody without an administrator sign-in
 * while INSIGHTS_PUBLIC is on. Runs after AuthenticateListener, which decides who an administrator is.
 *
 * Every GET and HEAD counts against the limit of its IP address, whether the answer comes from the cache or not.
 * A successful GET is kept for 5 minutes and then expires; nothing invalidates it earlier. The key is made of the route
 * and its path parameters only, so query parameters never create entries. The activity is kept only without filter and
 * cursor, every other activity request is computed.
 */
final class VisitorListener
{
    private const TTL_SECONDS = 300;
    private const PRUNE_SECONDS = 3600;
    private const ACTIVITY_PARAMETERS = ['from', 'to', 'user', 'tags', 'before'];
    /** Request attribute with the cache key under which the response is to be stored. */
    private const STORE = '_visitor_cache_key';

    public function __construct(
        #[Autowire(service: 'insights.cache')]
        private readonly FilesystemAdapter $cache,
        #[Autowire(service: 'limiter.insights')]
        private readonly RateLimiterFactoryInterface $limiter,
        #[Autowire(env: 'bool:INSIGHTS_PUBLIC')]
        private readonly bool $insightsPublic,
        #[Autowire('%kernel.secret%')]
        private readonly string $secret,
    ) {
    }

    #[AsEventListener(priority: -10)]
    public function onRequest(RequestEvent $event): void
    {
        $request = $event->getRequest();
        if (!$this->insightsPublic
            || !$event->isMainRequest()
            || !$request->isMethodCacheable()
            // Decoded once, as the router does before it matches.
            || !str_starts_with(rawurldecode($request->getPathInfo()), '/api/insights/')
            || AuthenticateListener::isAdministrator($request)
        ) {
            return;
        }

        $this->pruneNowAndThen();
        $this->limit($request);

        // A HEAD response has no body to keep.
        if (!$request->isMethod('GET') || $this->isFilteredActivity($request)) {
            return;
        }

        $key = 'response.'.hash('xxh128', strtolower(json_encode([$request->attributes->get('_route'), $request->attributes->get('_route_params')], \JSON_THROW_ON_ERROR)));
        $item = $this->cache->getItem($key);
        if ($item->isHit()) {
            $event->setResponse(JsonResponse::fromJsonString($item->get()));
        } else {
            $request->attributes->set(self::STORE, $key);
        }
    }

    #[AsEventListener]
    public function onResponse(ResponseEvent $event): void
    {
        $key = $event->getRequest()->attributes->get(self::STORE);
        $response = $event->getResponse();
        if (null === $key || !$event->isMainRequest() || 200 !== $response->getStatusCode()) {
            return;
        }

        $this->cache->save($this->cache->getItem($key)->set($response->getContent())->expiresAfter(self::TTL_SECONDS));
    }

    private function limit(Request $request): void
    {
        // The address itself is never stored, only a keyed hash of it.
        $limit = $this->limiter->create(hash_hmac('sha256', (string) $request->getClientIp(), $this->secret))->consume();
        if (!$limit->isAccepted()) {
            throw new TooManyRequestsHttpException(max(1, $limit->getRetryAfter()->getTimestamp() - time()), 'Too many requests.');
        }
    }

    private function isFilteredActivity(Request $request): bool
    {
        if ('/api/insights/activity' !== rawurldecode($request->getPathInfo())) {
            return false;
        }

        // Empty means not set, as in ActivityController.
        return array_any(self::ACTIVITY_PARAMETERS, static fn (string $name) => '' !== trim($request->query->getString($name)));
    }

    /** Without a cron job, expired files stay on disk until somebody removes them: at most once an hour, a visitor request does. */
    private function pruneNowAndThen(): void
    {
        $this->cache->get('pruned', function (ItemInterface $item): bool {
            $item->expiresAfter(self::PRUNE_SECONDS);

            return $this->cache->prune();
        });
    }
}
