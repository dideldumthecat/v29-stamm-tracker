<?php

namespace App\Tests\KeyFigures;

use App\KeyFigures\KeyFigures;
use App\KeyFigures\Measures;
use App\KeyFigures\PileSections;
use PHPUnit\Framework\TestCase;

/** The pile cards on Measures alone: no database, no HTTP. */
class PileSectionsTest extends TestCase
{
    private const NAMES = [
        'source' => 'Polternummer', 'sawn' => 'Gesägt', 'unsawable' => 'Nicht sägbar', 'sawn_cross_section' => 'Gesägter Querschnitt',
        'mid_diameter_max' => 'Durchmesser groß', 'mid_diameter_min' => 'Durchmesser klein', 'length' => 'Länge',
    ];
    private const PILES = [
        ['id' => 'p1', 'label' => '2601-010145 (Krummes F)', 'number' => '2601-010145', 'location' => 'Krummes F', 'latitude' => 51.1, 'longitude' => 12.3, 'stacked_volume' => 51.52],
        ['id' => 'p2', 'label' => '02', 'number' => null, 'location' => null, 'latitude' => null, 'longitude' => null, 'stacked_volume' => null],
        ['id' => 'p3', 'label' => '2601-010200', 'number' => '2601-010200', 'location' => null, 'latitude' => null, 'longitude' => null, 'stacked_volume' => null],
    ];

    /**
     * @param list<Measures> $items
     *
     * @return list<array<string, mixed>>
     */
    private function sections(array $items): array
    {
        return (new PileSections(new KeyFigures()))->build($items, self::PILES, self::NAMES);
    }

    private static function stem(string $id, string $pile = 'p1', ?float $max = 30, ?float $min = 30, bool $unsawable = false, ?string $sawnAt = null, ?float $width = null, ?float $height = null): Measures
    {
        return new Measures($id, null, $id, $max, $min, 4.0, $width, $height, null !== $width, null !== $sawnAt && null === $width, $unsawable, $pile, new \DateTimeImmutable('2026-10-01 UTC'), null === $sawnAt ? null : new \DateTimeImmutable($sawnAt));
    }

    private static function beam(string $stem, string $letter, string $createdAt, ?float $width = 14.7, ?float $height = 14.7): Measures
    {
        return new Measures("$stem-$letter", $stem, "$stem-$letter", null, null, 4.0, $width, $height, null !== $width, false, false, null, new \DateTimeImmutable($createdAt));
    }

    public function testOnlyPilesWithAStemGetACardNewestPileFirst(): void
    {
        $sections = $this->sections([self::stem('1', 'p1'), self::stem('2', 'p3'), self::stem('3', 'unknown'), self::stem('4', 'p3')]);

        self::assertSame(['pile-p3', 'pile-p1'], array_column($sections, 'key'), 'descending by id, whatever the order of the piles');
        self::assertSame(['2601-010200', '2601-010145 (Krummes F)'], array_column($sections, 'label'));
        self::assertSame([2, 1], array_column($sections, 'stems'));
        self::assertSame(51.52, $sections[1]['stacked_volume']);
    }

    public function testAPileWithoutMasterDataIsNamedByItsOption(): void
    {
        self::assertSame('02', $this->sections([self::stem('1', 'p2')])[0]['label']);
    }

    public function testAnEmptyPileHasNoBeamsAndNothingToCalculate(): void
    {
        $section = $this->sections([self::stem('1'), self::stem('2')])[0];

        self::assertSame(['sawn' => 0, 'not_sawable' => 0, 'open' => 2], $section['progress']);
        self::assertNull($section['sawn_timber_m3']);
        self::assertSame(['large' => 0, 'small' => 0], $section['beams']);
        self::assertSame(['large' => '14×14 (groß)', 'small' => '10×14 (klein)'], $section['size_labels']);
    }

    public function testProgressAndSawnTimberUseTheDefinitionsOfTheSawingSection(): void
    {
        $items = [
            self::stem('1', max: 40, min: 40), self::beam('1', 'A', '2026-11-10 08:00:00 UTC'), self::beam('1', 'B', '2026-11-10 08:00:00 UTC', 10.5, 14.7),
            self::stem('2', unsawable: true),
            self::stem('3'),
            self::stem('4', 'p3'),
        ];

        $section = $this->sections($items)[1]; // p3 is the first card

        self::assertSame(['sawn' => 1, 'not_sawable' => 1, 'open' => 1], $section['progress']);
        self::assertEqualsWithDelta((0.147 * 0.147 + 0.105 * 0.147) * 4.0, $section['sawn_timber_m3'], 1e-9);
    }

    public function testTheBeamsAreCountedBySizeAndAStemSawnWholeIsOneBeam(): void
    {
        $items = [
            self::stem('1'), self::beam('1', 'A', '2026-11-10 08:00:00 UTC'), self::beam('1', 'B', '2026-11-10 08:00:00 UTC', 10.5, 14.7), self::beam('1', 'C', '2026-11-10 08:00:00 UTC', null, null),
            self::stem('2', sawnAt: '2026-11-03 09:00:00 UTC', width: 14.7, height: 14.7),
            self::stem('3', sawnAt: '2026-11-03 09:00:00 UTC', width: null), // checkmark only: in neither size
            self::stem('4', 'p3', sawnAt: '2026-11-03 09:00:00 UTC', width: 10.5, height: 14.7),
        ];

        $sections = $this->sections($items);

        self::assertSame(['large' => 0, 'small' => 1], $sections[0]['beams'], 'p3');
        self::assertSame(['large' => 2, 'small' => 1], $sections[1]['beams'], 'p1: a beam without a cross-section counts in neither size');
    }

    public function testTheNotesNameTheAttributes(): void
    {
        $notes = array_column($this->sections([self::stem('1')])[0]['notes'], 'text', 'term');

        self::assertSame(['Stämme', 'Fortschritt', 'Ausbeute', 'Schnittholz', 'Groß und klein'], array_keys($notes));
        self::assertStringContainsString('Polternummer', $notes['Stämme']);
        self::assertStringContainsString('Breite × Höhe × Länge', $notes['Schnittholz']);
        self::assertStringContainsString('mindestens 12 cm', $notes['Groß und klein']);
    }
}
