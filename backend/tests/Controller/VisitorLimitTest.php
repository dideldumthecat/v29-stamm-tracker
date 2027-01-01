<?php

namespace App\Tests\Controller;

use App\Controller\SessionController;
use App\Entity\EventType;
use App\Entity\TimberItemEvent;
use App\Entity\User;
use App\Entity\UserRole;
use App\Tests\Support\Groups;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\BrowserKit\Cookie;
use Symfony\Component\Uid\Uuid;

/** Cache and rate limit for visitors below /api/insights/ (VisitorListener). */
class VisitorLimitTest extends WebTestCase
{
    private const ACTIVITY = '/api/insights/activity';

    private KernelBrowser $client;
    private string $switchBefore;

    protected function setUp(): void
    {
        $this->switchBefore = $_SERVER['INSIGHTS_PUBLIC'];
        $_SERVER['INSIGHTS_PUBLIC'] = $_ENV['INSIGHTS_PUBLIC'] = '1';
        $this->client = static::createClient();
        self::getContainer()->get('insights.cache')->clear();

        $em = self::getContainer()->get(EntityManagerInterface::class);
        $em->persist(new User('Ottilie', UserRole::Admin, Groups::v29($em), User::hashToken(User::normalizeToken('admin-test-token'))));
        $em->persist(new User('Kunigunde', UserRole::User, Groups::v29($em), User::hashToken(User::normalizeToken('user-test-token'))));
        $em->flush();
    }

    protected function tearDown(): void
    {
        self::getContainer()->get('insights.cache')->clear();
        $_SERVER['INSIGHTS_PUBLIC'] = $_ENV['INSIGHTS_PUBLIC'] = $this->switchBefore;
        parent::tearDown();
    }

    public function testAVisitorResponseIsCachedAndUnknownParametersShareTheEntry(): void
    {
        $first = $this->get('/api/insights/snapshot');
        $this->addUser();

        self::assertSame($first, $this->get('/api/insights/snapshot'));
        self::assertSame($first, $this->get('/api/insights/snapshot?nonsense=1'));
        self::assertResponseHeaderSame('Cache-Control', 'no-cache, private');
    }

    public function testViewsAreNeverMixedAndAnAdministratorIsAlwaysServedFresh(): void
    {
        $visitor = $this->get('/api/insights/snapshot');
        $admin = $this->get('/api/insights/snapshot', 'admin');
        self::assertStringContainsString('Ottilie', $admin);
        self::assertStringNotContainsString('Ottilie', $this->get('/api/insights/snapshot'));

        $this->addUser();
        self::assertStringContainsString('Balthasar', $this->get('/api/insights/snapshot', 'admin'));
        self::assertSame($visitor, $this->get('/api/insights/snapshot'));
    }

    public function testOnlyTheUnfilteredFirstActivityPageIsCached(): void
    {
        $this->get(self::ACTIVITY);
        $this->get(self::ACTIVITY.'?from=2026-01-01');
        $this->record();

        self::assertSame(0, $this->entries(self::ACTIVITY));
        self::assertSame(0, $this->entries(self::ACTIVITY.'?from=&nonsense=1'), 'an empty filter is none');
        self::assertSame(1, $this->entries(self::ACTIVITY.'?from=2026-01-01'));
    }

    public function testErrorsAreNotCached(): void
    {
        $path = '/api/insights/timber-items/00000000-0000-7000-8000-000000000001/key-figures';
        $this->client->request('GET', $path);
        self::assertResponseStatusCodeSame(404);
        $this->client->request('GET', $path);
        self::assertResponseStatusCodeSame(404);
    }

    public function testTooManyRequestsAreRefusedForVisitorsOnly(): void
    {
        for ($i = 0; $i < 120; ++$i) {
            $this->get('/api/insights/snapshot');
        }

        $this->client->request('GET', '/api/insights/snapshot');
        self::assertResponseStatusCodeSame(429);
        self::assertGreaterThanOrEqual(1, (int) $this->client->getResponse()->headers->get('Retry-After'));
        self::assertSame(['errors' => [['field' => '', 'message' => 'Too many requests.']]], json_decode($this->client->getResponse()->getContent(), true));

        // Another address has its own count.
        $this->client->request('GET', '/api/insights/snapshot', server: ['REMOTE_ADDR' => '192.0.2.7']);
        self::assertResponseIsSuccessful();

        $this->get('/api/insights/snapshot', 'admin');
        $this->get('/api/snapshot', 'user');
        $this->get('/api/session');
    }

    private function get(string $path, ?string $as = null): string
    {
        $this->client->getCookieJar()->clear();
        if ($as) {
            $this->client->getCookieJar()->set(new Cookie(SessionController::COOKIE, $as.'-test-token'));
        }
        $this->client->request('GET', $path);
        self::assertResponseIsSuccessful("$path as $as");

        return $this->client->getResponse()->getContent();
    }

    private function entries(string $path): int
    {
        return json_decode($this->get($path), true)['entries_unfiltered'];
    }

    private function addUser(): void
    {
        $em = self::getContainer()->get(EntityManagerInterface::class);
        $em->persist(new User('Balthasar', UserRole::User, Groups::v29($em), User::hashToken(User::normalizeToken('other-test-token'))));
        $em->flush();
    }

    /** One event, written directly: the activity reads the event log only. */
    private function record(): void
    {
        $this->client->getCookieJar()->clear();
        $em = self::getContainer()->get(EntityManagerInterface::class);
        $user = $em->getRepository(User::class)->findOneBy(['name' => 'Ottilie']);
        $now = new \DateTimeImmutable();
        $em->persist(new TimberItemEvent(Uuid::v7(), Uuid::v7(), EventType::Created, ['parent_id' => null], $now, $user, null, $now));
        $em->flush();
    }
}
