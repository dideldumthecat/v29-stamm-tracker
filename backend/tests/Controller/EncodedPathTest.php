<?php

namespace App\Tests\Controller;

use App\Controller\SessionController;
use App\Entity\User;
use App\Entity\UserRole;
use App\Tests\Support\Groups;
use Doctrine\ORM\EntityManagerInterface;
use Monolog\Handler\TestHandler;
use Monolog\LogRecord;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\BrowserKit\Cookie;

/** The router matches the decoded path, so the sign-in check and the request log have to decode it the same way. */
class EncodedPathTest extends WebTestCase
{
    private const TOKEN = 'Kerstin-test-token';

    private KernelBrowser $client;
    private EntityManagerInterface $em;
    private User $kerstin;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->em = self::getContainer()->get(EntityManagerInterface::class);
        $this->em->persist($this->kerstin = new User('Kerstin', UserRole::User, Groups::v29($this->em), User::hashToken(User::normalizeToken(self::TOKEN))));
        $this->em->flush();
    }

    /** @return iterable<string, array{string}> */
    public static function adminPaths(): iterable
    {
        foreach (['/%61pi/admin/groups', '/api/%61dmin/groups', '/api/%61dmin/attributes', '/api/%69nsights/activity'] as $path) {
            yield $path => [$path];
        }
    }

    #[DataProvider('adminPaths')]
    public function testAnEncodedAdministrationPathNeedsTheAdministrationRole(string $path): void
    {
        $this->client->request('GET', $path);
        self::assertResponseStatusCodeSame(401);

        $this->client->getCookieJar()->set(new Cookie(SessionController::COOKIE, self::TOKEN));
        $this->client->request('GET', $path);
        self::assertResponseStatusCodeSame(403);
    }

    public function testAnEncodedInviteRequestWithoutASignInChangesNothing(): void
    {
        $hash = fn (): string => $this->em->getConnection()->fetchOne('SELECT token_hash FROM users WHERE id = ?', [$this->kerstin->id->toBinary()]);
        $before = $hash();
        $this->em->clear();

        $this->client->request('POST', '/%61pi/admin/users/'.$this->kerstin->id->toRfc4122().'/invite');

        self::assertSame(
            ['status' => 401, 'token_hash' => $before],
            ['status' => $this->client->getResponse()->getStatusCode(), 'token_hash' => $hash()],
        );
    }

    public function testAnEncodedRequestIsLoggedWithThePathAsSent(): void
    {
        $this->client->disableReboot();
        $log = new TestHandler();
        self::getContainer()->get('monolog.logger.api_request')->pushHandler($log);

        $this->client->request('GET', '/%61pi/admin/groups');

        self::assertSame(['/%61pi/admin/groups'], array_map(static fn (LogRecord $record) => $record->context['path'], $log->getRecords()));
    }
}
