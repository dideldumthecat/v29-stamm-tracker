<?php

namespace App\Tests\Alert;

use App\Alert\Alerts;
use App\Alert\UnsyncedDevices;
use App\KeyFigures\KeyFigures;
use App\KeyFigures\Measures;
use Doctrine\DBAL\Connection;
use PHPUnit\Framework\TestCase;

/** The alert "Mittendurchmesser fehlt" on Measures alone (the devices have their own tests in DeviceTest). */
class AlertsTest extends TestCase
{
    private static function stem(?string $tag, ?float $max = null, ?float $min = null, bool $sawn = false, bool $unsawable = false): Measures
    {
        return new Measures("id-$tag", null, $tag, $max, $min, 4.1, null, null, false, $sawn, $unsawable);
    }

    /**
     * @param list<Measures> $measures
     *
     * @return ?array<string, mixed>
     */
    private static function missing(array $measures): ?array
    {
        $sections = (new Alerts(new UnsyncedDevices(self::createStub(Connection::class)), new KeyFigures()))->sections($measures, new \DateTimeImmutable());

        return $sections[0] ?? null;
    }

    public function testListsProcessedStemsWithoutAnyDiameterByTagAndThoseWithoutTagLast(): void
    {
        $section = self::missing([
            self::stem(null, sawn: true),
            self::stem('99', unsawable: true),
            self::stem('100', 40, 38, sawn: true), // measured
            self::stem('68', sawn: true),
        ]);

        $expected = json_decode(file_get_contents(__DIR__.'/../../../frontend/shared/fixtures/dashboard-missing-mid-diameter.json'), true, flags: \JSON_THROW_ON_ERROR);
        self::assertSame($expected, $section);
    }

    public function testOneDiameterIsEnoughAndZeroIsNotMeasured(): void
    {
        self::assertNull(self::missing([self::stem('1', 40, null, sawn: true), self::stem('2', null, 35, unsawable: true)]));
        self::assertSame([['tag' => '3']], self::missing([self::stem('3', 0, 0, sawn: true)])['stems']);
    }

    public function testUnprocessedStemsAreNotListedAndBeamsNever(): void
    {
        $beam = new Measures('id-1-A', 'id-1', '1-A', null, null, 4.1, 14.7, 14.7, true, false);

        self::assertNull(self::missing([self::stem('1')]), 'not processed');
        // Sawn by its beam: the stem is listed, not the beam
        self::assertSame([['tag' => '1']], self::missing([self::stem('1'), $beam])['stems']);
    }

    public function testTheDescriptionHasASingularAndAPlural(): void
    {
        self::assertSame('1 bearbeiteter Stamm (gesägt oder nicht sägbar) ohne Mittendurchmesser.', self::missing([self::stem('1', sawn: true)])['description']);
        self::assertSame('2 bearbeitete Stämme (gesägt oder nicht sägbar) ohne Mittendurchmesser.', self::missing([self::stem('1', sawn: true), self::stem('2', sawn: true)])['description']);
    }

    public function testNoHitMeansNoSection(): void
    {
        self::assertNull(self::missing([]));
    }
}
