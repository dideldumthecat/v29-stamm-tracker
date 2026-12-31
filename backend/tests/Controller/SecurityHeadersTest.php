<?php

namespace App\Tests\Controller;

use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

class SecurityHeadersTest extends WebTestCase
{
    #[DataProvider('responses')]
    public function testPhpResponsesCarryTheHeadersOfTheHtaccess(string $path, int $status): void
    {
        $client = static::createClient();
        $client->request('GET', $path);

        self::assertResponseStatusCodeSame($status);

        $htaccess = (string) file_get_contents(__DIR__.'/../../public/.htaccess');
        preg_match_all('/^\s*Header always set (\S+) "(.*)"$/m', $htaccess, $headers, \PREG_SET_ORDER);
        self::assertCount(5, $headers);
        foreach ($headers as [, $name, $value]) {
            self::assertResponseHeaderSame($name, $value);
        }
    }

    /**
     * @return iterable<string, array{string, int}>
     */
    public static function responses(): iterable
    {
        yield 'success' => ['/api/ping', 200];
        yield 'not signed in' => ['/api/snapshot', 401];
        yield 'unknown route' => ['/api/unknown', 404];
    }
}
