<?php

namespace App\Tests\Device;

use App\Alert\UnsyncedDevices;
use App\Controller\SessionController;
use App\Device\DeviceRegistry;
use App\Entity\User;
use App\Entity\UserRole;
use App\EventListener\DeviceListener;
use App\Tests\Support\Groups;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\BrowserKit\Cookie;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Event\TerminateEvent;
use Symfony\Component\Uid\Uuid;

/**
 * The table "devices" (written from the request headers of the app) and the dashboard section built from it.
 * The fixture dashboard-unsynced-devices.json is the expectation for the section.
 */
class DeviceTest extends WebTestCase
{
    private const INSTALL_ID = '5b0e3a1c-7d2f-4c8e-9a41-0f6d2b7c3e11';

    private KernelBrowser $client;
    private Connection $db;
    private EntityManagerInterface $em;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->em = self::getContainer()->get(EntityManagerInterface::class);
        $this->db = self::getContainer()->get(Connection::class);
        $this->em->persist(new User('Kerstin', UserRole::User, Groups::v29($this->em), User::hashToken(User::normalizeToken('Kerstin-test-token'))));
        $this->em->persist(new User('Ada', UserRole::Admin, Groups::v29($this->em), User::hashToken(User::normalizeToken('Ada-test-token'))));
        $this->em->flush();
    }

    private function signIn(string $name = 'Kerstin'): void
    {
        $this->client->getCookieJar()->set(new Cookie(SessionController::COOKIE, "$name-test-token"));
    }

    /** @return array<string, mixed>|null */
    private function row(string $installId = self::INSTALL_ID): ?array
    {
        return $this->db->fetchAssociative('SELECT d.*, u.name FROM devices d JOIN users u ON u.id = d.user_id WHERE d.install_id = ?', [Uuid::fromString($installId)->toBinary()]) ?: null;
    }

    /** @param array<string, string> $headers */
    private function get(array $headers, string $path = '/api/snapshot'): void
    {
        $this->client->request('GET', $path, server: array_combine(array_map(static fn (string $name) => 'HTTP_'.strtoupper(str_replace('-', '_', $name)), array_keys($headers)), $headers));
    }

    public function testARequestCreatesTheRowAndTheNextOneOverwritesIt(): void
    {
        $this->signIn();
        $this->get(['X-Install-Id' => self::INSTALL_ID, 'X-Device-Label' => 'iPhone, iOS 18.6, Safari', 'X-Pending-Entries' => '3', 'X-Pending-Photos' => '2', 'X-Oldest-Pending-Age-Min' => '90']);

        $first = $this->row();
        self::assertSame(['Kerstin', 'iPhone, iOS 18.6, Safari', 3, 2], [$first['name'], $first['label'], (int) $first['pending_entries'], (int) $first['pending_photos']]);
        self::assertNull($first['last_synced_at']);
        self::assertEqualsWithDelta(time() - 90 * 60, strtotime($first['oldest_pending_at'].' UTC'), 5);

        $this->signIn('Ada');
        $this->get(['X-Install-Id' => strtoupper(self::INSTALL_ID), 'X-Pending-Entries' => '0', 'X-Pending-Photos' => '0']);

        $second = $this->row();
        self::assertSame(1, (int) $this->db->fetchOne('SELECT COUNT(*) FROM devices'));
        self::assertSame(['Ada', null, 0, 0, null], [$second['name'], $second['label'], (int) $second['pending_entries'], (int) $second['pending_photos'], $second['oldest_pending_at']]);
        self::assertSame($first['first_seen_at'], $second['first_seen_at']);
    }

    public function testTheLabelIsCutAtEightyCharacters(): void
    {
        $this->signIn();
        $this->get(['X-Install-Id' => self::INSTALL_ID, 'X-Device-Label' => str_repeat('x', 200)]);

        self::assertSame(str_repeat('x', 80), $this->row()['label']);
    }

    public function testRequestsWithoutAValidInstallIdTheAdministrationAndAnonymousOnesChangeNothing(): void
    {
        $this->signIn();
        $this->get(['X-Pending-Entries' => '3']);
        $this->get(['X-Install-Id' => 'not-a-uuid', 'X-Pending-Entries' => '3']);
        $this->signIn('Ada');
        $this->get(['X-Install-Id' => self::INSTALL_ID], '/api/admin/me');
        $this->get(['X-Install-Id' => self::INSTALL_ID], '/api/insights/dashboard');
        $this->client->getCookieJar()->clear();
        $this->get(['X-Install-Id' => self::INSTALL_ID]);

        self::assertSame(0, (int) $this->db->fetchOne('SELECT COUNT(*) FROM devices'));
    }

    public function testInvalidNumbersCountAsNothingPending(): void
    {
        $this->signIn();
        $this->get(['X-Install-Id' => self::INSTALL_ID, 'X-Pending-Entries' => '-4', 'X-Pending-Photos' => 'many', 'X-Oldest-Pending-Age-Min' => '-1']);

        $row = $this->row();
        self::assertSame([0, 0, null], [(int) $row['pending_entries'], (int) $row['pending_photos'], $row['oldest_pending_at']]);
    }

    public function testASuccessfulSyncOrPhotoUploadSetsTheSyncTimeAndLaterRequestsKeepIt(): void
    {
        $this->signIn();
        $headers = ['HTTP_X_INSTALL_ID' => self::INSTALL_ID];
        $this->client->jsonRequest('POST', '/api/sync', ['events' => 'broken'], $headers);
        self::assertResponseStatusCodeSame(400);
        self::assertNull($this->row()['last_synced_at'], 'a failed sync is no sync');

        $this->client->jsonRequest('POST', '/api/sync', ['events' => []], $headers);
        self::assertResponseIsSuccessful();
        $synced = $this->row()['last_synced_at'];
        self::assertNotNull($synced);

        $this->get(['X-Install-Id' => self::INSTALL_ID]);
        self::assertSame($synced, $this->row()['last_synced_at']);
    }

    public function testAFailingWriteIsLoggedAndDoesNotReachTheRequest(): void
    {
        $connection = $this->createStub(Connection::class);
        $connection->method('executeStatement')->willThrowException(new \RuntimeException('database gone'));
        $logger = $this->createMock(LoggerInterface::class);
        $logger->expects(self::once())->method('error');
        $request = Request::create('/api/snapshot', server: ['HTTP_X_INSTALL_ID' => self::INSTALL_ID]);
        $request->attributes->set('user', $this->em->getRepository(User::class)->findOneBy(['name' => 'Kerstin']));

        (new DeviceListener(new DeviceRegistry($connection), $logger))(new TerminateEvent(self::$kernel, $request, new Response()));
    }

    private function device(string $user, string $installId, ?string $label, int $entries, int $photos, ?string $oldest, ?string $synced): void
    {
        $this->db->executeStatement(
            'INSERT INTO devices (install_id, user_id, label, first_seen_at, last_seen_at, last_synced_at, pending_entries, pending_photos, oldest_pending_at)
             SELECT ?, id, ?, ?, ?, ?, ?, ?, ? FROM users WHERE name = ?',
            [Uuid::fromString($installId)->toBinary(), $label, '2026-11-01 08:00:00', '2026-11-21 11:00:00', $synced, $entries, $photos, $oldest, $user],
        );
    }

    /** @return ?array<string, mixed> */
    private function section(): ?array
    {
        return self::getContainer()->get(UnsyncedDevices::class)->section(new \DateTimeImmutable('2026-11-21 12:00:00 UTC'));
    }

    public function testWithoutAnOverdueDeviceThereIsNoSection(): void
    {
        self::assertNull($this->section());
    }

    public function testOverdueDevicesAreGroupedByUserAndOrderedByTheirOldestEntry(): void
    {
        $this->em->persist(new User('Sägewerk', UserRole::User, Groups::v29($this->em), User::hashToken(User::normalizeToken('Saegewerk-test-token'))));
        $this->em->persist(new User('Florian', UserRole::Admin, Groups::v29($this->em), User::hashToken(User::normalizeToken('Florian-test-token'))));
        $this->em->flush();
        // Inserted in the wrong order on purpose
        $this->device('Florian', 'e3a7b158-4c90-4d26-b1f3-2d8c6a0e9f33', null, 0, 3, '2026-11-19 14:00:00', '2026-11-18 16:30:00');
        $this->device('Sägewerk', 'c92d4f60-1b3a-4e75-8d02-6a9e5f8b1d22', 'iPhone, iOS 18.6, Safari', 1, 0, '2026-11-20 09:00:00', null);
        $this->device('Sägewerk', '5b0e3a1c-7d2f-4c8e-9a41-0f6d2b7c3e11', 'SM-A515F, Android 13, Chrome', 4, 2, '2026-11-19 08:15:00', '2026-11-19 07:50:00');
        // Not overdue: exactly 24 hours, younger, nothing pending
        $this->device('Ada', 'a1000000-0000-4000-8000-000000000001', 'A', 1, 0, '2026-11-20 12:00:00', null);
        $this->device('Ada', 'a1000000-0000-4000-8000-000000000002', 'B', 1, 0, '2026-11-21 10:00:00', null);
        $this->device('Ada', 'a1000000-0000-4000-8000-000000000003', 'C', 0, 0, null, null);

        $expected = json_decode(file_get_contents(__DIR__.'/../../../frontend/shared/fixtures/dashboard-unsynced-devices.json'), true, flags: \JSON_THROW_ON_ERROR);

        self::assertSame($expected, $this->section());
    }
}
