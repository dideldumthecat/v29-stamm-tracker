<?php

namespace App\Tests\Controller;

use App\Controller\SessionController;
use App\Entity\Attribute;
use App\Entity\AttributeType;
use App\Entity\EventType;
use App\Entity\TimberItemEvent;
use App\Entity\User;
use App\Entity\UserGroup;
use App\Entity\UserRole;
use App\Projection\TimberItemProjector;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\BrowserKit\Cookie;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\Uid\Uuid;

/**
 * Who may call what with the feature switch INSIGHTS_PUBLIC on and off, and that the visitor view below /api/insights/ names no user.
 * Two people of one group and one of another have recorded something; one of them has a device that is overdue.
 */
class InsightsAccessTest extends WebTestCase
{
    /** Visitors by the name of their token; null = no cookie. */
    private const VISITORS = [null, 'Unknown', 'Rudolfine', 'Kunigunde'];
    private const PHOTO = '00000000-0000-7000-8000-0000000000f1';

    private KernelBrowser $client;
    private EntityManagerInterface $em;
    private string $switchBefore;
    /** @var array<string, User> by name */
    private array $users = [];
    /** @var array<string, UserGroup> by name */
    private array $groups = [];
    private Uuid $item;

    protected function setUp(): void
    {
        $this->switchBefore = $_SERVER['INSIGHTS_PUBLIC'];
        $this->client = static::createClient();
    }

    protected function tearDown(): void
    {
        $_SERVER['INSIGHTS_PUBLIC'] = $_ENV['INSIGHTS_PUBLIC'] = $this->switchBefore;
        array_map('unlink', glob('/tmp/v29-photos-test/*/*.jpg') ?: []);
        parent::tearDown();
    }

    private function switch(bool $on): void
    {
        $_SERVER['INSIGHTS_PUBLIC'] = $_ENV['INSIGHTS_PUBLIC'] = $on ? '1' : '0';
        // The value is read once per container.
        self::ensureKernelShutdown();
        $this->client = static::createClient();
        // Cached responses and counted requests of earlier tests would leak into this one.
        self::getContainer()->get('insights.cache')->clear();
        $this->seed();
    }

    private function seed(): void
    {
        $this->em = self::getContainer()->get(EntityManagerInterface::class);
        foreach (['Forstbetrieb', 'Zimmerei', 'Niemand'] as $name) {
            $this->em->persist($this->groups[$name] = new UserGroup($name, true));
        }
        foreach ([
            'Ottilie' => [UserRole::Admin, 'Forstbetrieb', null],
            'Kunigunde' => [UserRole::User, 'Forstbetrieb', null],
            'Balthasar' => [UserRole::Superadmin, 'Zimmerei', null],
            'Rudolfine' => [UserRole::Admin, 'Zimmerei', new \DateTimeImmutable()],
        ] as $name => [$role, $group, $revokedAt]) {
            $this->users[$name] = new User($name, $role, $this->groups[$group], User::hashToken(User::normalizeToken($name.'-test-token')), revokedAt: $revokedAt);
            $this->em->persist($this->users[$name]);
        }
        $attributes = [];
        foreach (['mid_diameter_max', 'mid_diameter_min', 'length', 'sawn', 'unsawable', 'sawn_cross_section', 'source', 'notes', 'photos'] as $order => $key) {
            $this->em->persist($attributes[$key] = new Attribute("Merkmal $order", 'notes' === $key ? AttributeType::Text : AttributeType::Boolean, sortOrder: $order, key: $key));
        }
        // Three syncs within one second: one entry per person, one per group for visitors.
        $this->item = Uuid::v7();
        $events = [
            ['Ottilie', EventType::Created, ['parent_id' => null], '2026-11-18 08:00:00.100'],
            ['Kunigunde', EventType::TagAssigned, ['tag_number' => '104'], '2026-11-18 08:00:00.200'],
            ['Balthasar', EventType::AttributeRecorded, ['attribute_id' => $attributes['notes']->id->toRfc4122(), 'value' => 'krumm'], '2026-11-18 08:00:00.300'],
        ];
        foreach ($events as [$name, $type, $data, $at]) {
            $when = new \DateTimeImmutable("$at UTC");
            $this->em->persist(new TimberItemEvent(Uuid::v7(), $this->item, $type, $data, $when, $this->users[$name], null, $when));
        }
        $this->em->flush();
        self::getContainer()->get(TimberItemProjector::class)->project($this->item);
        $this->em->getConnection()->executeStatement(
            'INSERT INTO devices (install_id, user_id, label, first_seen_at, last_seen_at, pending_entries, pending_photos, oldest_pending_at) VALUES (?, ?, NULL, ?, ?, 1, 0, ?)',
            [Uuid::v4()->toBinary(), $this->users['Kunigunde']->id->toBinary(), '2026-11-01 08:00:00', '2026-11-01 08:00:00', '2026-11-01 08:00:00'],
        );
        $this->em->clear();
    }

    private function call(string $method, string $path, ?string $as = null): int
    {
        $this->client->getCookieJar()->clear();
        if ($as) {
            $this->client->getCookieJar()->set(new Cookie(SessionController::COOKIE, $as.'-test-token'));
        }
        $this->client->request($method, $path);

        return $this->client->getResponse()->getStatusCode();
    }

    /** @return array<string, mixed> */
    private function json(string $path, ?string $as = null): array
    {
        self::assertSame(200, $this->call('GET', $path, $as), "$path as $as");

        return json_decode($this->client->getResponse()->getContent(), true);
    }

    /** @return list<string> */
    private function insightsPaths(): array
    {
        return [
            '/api/insights/dashboard',
            '/api/insights/activity',
            '/api/insights/activity?tags=104',
            '/api/insights/activity?user='.$this->users['Ottilie']->id->toRfc4122(),
            '/api/insights/pile-cards',
            '/api/insights/snapshot',
            '/api/insights/timber-items/'.$this->item->toRfc4122().'/key-figures',
            // A user id where an item id belongs must not resolve to the user.
            '/api/insights/timber-items/'.$this->users['Ottilie']->id->toRfc4122().'/key-figures',
        ];
    }

    public function testNoAnswerToAVisitorNamesAUser(): void
    {
        $this->switch(true);

        foreach (self::VISITORS as $as) {
            foreach ($this->insightsPaths() as $path) {
                $status = $this->call('GET', $path, $as);
                self::assertContains($status, [200, 404], "$path as $as");
                $body = $this->client->getResponse()->getContent();
                foreach ($this->users as $name => $user) {
                    self::assertStringNotContainsStringIgnoringCase($name, $body, "$path as $as");
                    self::assertStringNotContainsStringIgnoringCase($user->id->toRfc4122(), $body, "$path as $as");
                }
            }
        }
    }

    public function testVisitorsGetGroupsInPlaceOfPeople(): void
    {
        $this->switch(true);
        $forst = ['id' => $this->groups['Forstbetrieb']->id->toRfc4122(), 'name' => 'Forstbetrieb'];
        $zimmerei = ['id' => $this->groups['Zimmerei']->id->toRfc4122(), 'name' => 'Zimmerei'];

        $snapshot = $this->json('/api/insights/snapshot');
        self::assertSame([$forst, $zimmerei], $snapshot['users'], 'the groups with users, by name');
        self::assertSame([], $snapshot['hidden_attribute_ids']);
        self::assertSame($forst['id'], $snapshot['timber_items'][0]['created_by']);
        self::assertSame($zimmerei['id'], array_values($snapshot['timber_items'][0]['values'])[0][0]['user_id']);

        $activity = $this->json('/api/insights/activity');
        self::assertSame([$forst, $zimmerei], $activity['users']);
        self::assertSame([$zimmerei, $forst], array_column($activity['entries'], 'user'), 'two people of one group make one run');
        self::assertSame(['entries' => 2, 'events' => 3, 'photos' => 0, 'users' => 2], $activity['totals']);
        self::assertSame(2, $activity['entries_unfiltered']);

        $filtered = $this->json('/api/insights/activity?user='.$forst['id']);
        self::assertSame([$forst], array_column($filtered['entries'], 'user'));
        self::assertSame(2, $filtered['entries_unfiltered']);
        self::assertSame([], $this->json('/api/insights/activity?user='.$this->users['Ottilie']->id->toRfc4122())['entries']);

        self::assertNotContains('unsynced_devices', array_column($this->json('/api/insights/dashboard')['sections'], 'type'));
        self::assertNotContains('missing_mid_diameter', array_column($this->json('/api/insights/dashboard')['sections'], 'type'));
    }

    /** @return iterable<string, array{bool}> */
    public static function switchPositions(): iterable
    {
        yield 'on' => [true];
        yield 'off' => [false];
    }

    #[DataProvider('switchPositions')]
    public function testAnAdministratorGetsNamesAndAlerts(bool $on): void
    {
        $this->switch($on);

        foreach (['Ottilie', 'Balthasar'] as $as) {
            self::assertSame(['Balthasar', 'Kunigunde', 'Ottilie', 'Rudolfine'], array_column($this->json('/api/insights/snapshot', $as)['users'], 'name'));
            $activity = $this->json('/api/insights/activity', $as);
            self::assertSame(['Balthasar', 'Kunigunde', 'Ottilie'], array_column($activity['users'], 'name'));
            self::assertSame(3, $activity['totals']['users']);
            self::assertContains('unsynced_devices', array_column($this->json('/api/insights/dashboard', $as)['sections'], 'type'));
            self::assertSame($on, $this->json('/api/session', $as)['insights_public']);
        }
    }

    public function testSwitchOffInsightsAreRefusedLikeTheAdministration(): void
    {
        $this->switch(false);

        foreach ([null => 401, 'Unknown' => 401, 'Rudolfine' => 401, 'Kunigunde' => 403] as $as => $status) {
            $as = '' === $as ? null : $as;
            foreach (['/api/admin/me', ...$this->insightsPaths()] as $path) {
                self::assertSame($status, $this->call('GET', $path, $as), "$path as $as");
            }
        }
        self::assertSame(401, $this->call('GET', '/api/photos/'.self::PHOTO));
        self::assertSame(404, $this->call('GET', '/api/photos/'.self::PHOTO, 'Kunigunde'), 'any user may see photos, as before');
    }

    public function testSwitchOnOpensThePhotoDownloads(): void
    {
        $this->switch(true);
        $file = tempnam(sys_get_temp_dir(), 'photo');
        file_put_contents($file, "\xFF\xD8\xFF\xE0".random_bytes(100));
        $this->client->getCookieJar()->set(new Cookie(SessionController::COOKIE, 'Ottilie-test-token'));
        $this->client->request('POST', '/api/photos', ['id' => self::PHOTO, 'timber_item_id' => $this->item->toRfc4122(), 'taken_at' => '2026-11-18T08:00:00.000Z'],
            ['file' => new UploadedFile($file, 'photo.jpg', 'image/jpeg', null, true)]);
        self::assertResponseStatusCodeSame(201);

        foreach (self::VISITORS as $as) {
            self::assertSame(200, $this->call('GET', '/api/photos/'.self::PHOTO, $as), (string) $as);
        }
    }

    public function testSwitchOnEverythingElseStillNeedsASignIn(): void
    {
        $this->switch(true);
        $admin = [];
        foreach (self::getContainer()->get('router')->getRouteCollection() as $route) {
            if (str_starts_with($route->getPath(), '/api/admin/')) {
                foreach ($route->getMethods() as $method) {
                    $admin[] = [$method, str_replace('{id}', Uuid::v7()->toRfc4122(), $route->getPath())];
                }
            }
        }
        self::assertGreaterThan(10, \count($admin));

        foreach (self::VISITORS as $as) {
            foreach ($admin as [$method, $path]) {
                self::assertContains($this->call($method, $path, $as), [401, 403], "$method $path as $as");
            }
        }
        foreach ([null, 'Unknown', 'Rudolfine'] as $as) {
            foreach ([['POST', '/api/photos'], ['POST', '/api/sync'], ['GET', '/api/snapshot']] as [$method, $path]) {
                self::assertSame(401, $this->call($method, $path, $as), "$method $path as $as");
            }
        }
    }

    /** The router decodes the path, so an encoded letter reaches the same controller. */
    #[DataProvider('switchPositions')]
    public function testAnEncodedPathIsCheckedLikeThePlainOne(bool $on): void
    {
        $this->switch($on);

        foreach (['/%61pi/admin/groups', '/api/%61dmin/groups', '/api/%61dmin/attributes'] as $path) {
            self::assertSame(401, $this->call('GET', $path), $path);
            self::assertSame(403, $this->call('GET', $path, 'Kunigunde'), $path);
        }
    }
}
