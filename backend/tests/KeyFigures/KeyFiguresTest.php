<?php

namespace App\Tests\KeyFigures;

use App\KeyFigures\KeyFigure;
use App\KeyFigures\KeyFigures;
use App\KeyFigures\Measures;
use App\KeyFigures\Missing;
use App\KeyFigures\StemFigures;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** The numbers and the texts, on Measures alone: no database, no export, no HTTP. */
class KeyFiguresTest extends TestCase
{
    private const NAMES = ['mid_diameter_max' => 'Durchmesser groß', 'mid_diameter_min' => 'Durchmesser klein', 'length' => 'Länge', 'sawn_cross_section' => 'Gesägter Querschnitt'];

    private KeyFigures $figures;

    protected function setUp(): void
    {
        $this->figures = new KeyFigures();
    }

    private static function stem(string $id, ?float $max = null, ?float $min = null, ?float $length = 4.1, bool $sawnMarked = false, ?float $width = null, ?float $height = null): Measures
    {
        return new Measures($id, null, $id, $max, $min, $length, $width, $height, null !== $width, $sawnMarked);
    }

    private static function beam(string $stem, string $letter, ?float $width = null, ?float $height = null, ?float $length = 4.1): Measures
    {
        return new Measures("$stem-$letter", $stem, "$stem-$letter", null, null, $length, $width, $height, null !== $width, false);
    }

    /** @param list<Measures> $items */
    private function stemFigures(array $items, string $id): StemFigures
    {
        return $this->figures->ofStems($items)[$id] ?? self::fail("No figures for stem $id");
    }

    /** @param list<KeyFigure> $figures
     * @return array<string, KeyFigure>
     */
    private static function byKey(array $figures): array
    {
        return array_combine(array_map(static fn (KeyFigure $figure) => $figure->key, $figures), $figures);
    }

    public function testWorkedExample(): void
    {
        $stem = self::stem('104', 40, 39);
        $beams = [self::beam('104', 'A', 14.7, 14.7), self::beam('104', 'B', 14.7, 14.7), self::beam('104', 'C', 10.5, 14.7), self::beam('104', 'D', 10.5, 14.7)];

        $result = $this->stemFigures([$stem, ...$beams], '104');

        self::assertEqualsWithDelta(0.502, $result->roundWood->volume, 0.0005);
        self::assertEqualsWithDelta(0.304, $result->sawnTimber->volume, 0.0005);
        self::assertEqualsWithDelta(0.60, $result->yield, 0.005);
        self::assertCount(4, $result->sawnTimber->pieces);
        self::assertFalse($result->sawnTimber->wholeStem);

        $card = self::byKey($this->figures->stemCard($result, self::NAMES));
        self::assertSame(['round_wood', 'sawn_timber', 'yield', 'diameter_class'], array_keys($card));
        self::assertSame(['Rundholz', 'fm', 'aus 40 × 39 cm und 4,10 m', 'π ÷ 4 × Durchmesser groß × Durchmesser klein × Länge', '0,785 × 0,40 m × 0,39 m × 4,10 m'], [$card['round_wood']->label, $card['round_wood']->unit, $card['round_wood']->source, $card['round_wood']->formula, $card['round_wood']->inserted]);
        self::assertSame('Vorläufige Formel: Durchmesser mit Rinde, kein Abzug.', $card['round_wood']->note);
        self::assertSame(['Summe der 4 Balken', 'Summe des Schnittholzes aller Balken', '0,089 + 0,089 + 0,063 + 0,063 m³'], [$card['sawn_timber']->source, $card['sawn_timber']->formula, $card['sawn_timber']->inserted]);
        self::assertSame(['%', 'Schnittholz ÷ Rundholz', 'Schnittholz ÷ Rundholz', '0,304 m³ ÷ 0,502 fm'], [$card['yield']->unit, $card['yield']->source, $card['yield']->formula, $card['yield']->inserted]);
    }

    /** @return iterable<string, array{list<Measures>, bool}> */
    public static function sawnCases(): iterable
    {
        yield 'only the checkmark' => [[self::stem('1', sawnMarked: true)], true];
        yield 'only a beam' => [[self::stem('1'), self::beam('1', 'A')], true];
        yield 'only a cross-section on the stem' => [[self::stem('1', width: 14.7, height: 14.7)], true];
        yield 'none of them' => [[self::stem('1', 40, 40)], false];
    }

    /** @param list<Measures> $items */
    #[DataProvider('sawnCases')]
    public function testSawnIsTheCheckmarkABeamOrACrossSection(array $items, bool $sawn): void
    {
        self::assertSame($sawn, $this->stemFigures($items, '1')->isSawn());
    }

    public function testOneDiameterCountsForBothAndSaysSo(): void
    {
        foreach ([self::stem('1', 40, null), self::stem('1', null, 40), self::stem('1', 40, 0), self::stem('1', 0, 40)] as $stem) {
            $round = $this->figures->roundWood($stem);

            self::assertEqualsWithDelta(M_PI / 4 * 0.4 * 0.4 * 4.1, $round->volume, 1e-9);
            self::assertTrue($round->oneDiameter);
        }

        $card = self::byKey($this->figures->stemCard($this->stemFigures([self::stem('1', 40, null)], '1'), self::NAMES))['round_wood'];
        self::assertSame('aus einem Durchmesser (40 cm) und 4,10 m', $card->source);
        self::assertSame('0,785 × 0,40 m × 0,40 m × 4,10 m', $card->inserted);
        self::assertStringContainsString('kreisrund', $card->note);
        self::assertFalse($this->figures->roundWood(self::stem('1', 40, 39))->oneDiameter);
    }

    public function testMissingInputsAreKeysAndTheTextNamesThem(): void
    {
        $none = $this->figures->roundWood(self::stem('2', 0, null, null));
        self::assertNull($none->volume);
        self::assertSame([Missing::Diameter, Missing::Length], $none->missing);

        $texts = [];
        foreach ([self::stem('2', null, null, 4.1), self::stem('3', 40, 39, null), self::stem('4', null, null, 0)] as $stem) {
            $card = $this->figures->stemCard($this->figures->ofStems([$stem])[$stem->id], self::NAMES);
            self::assertSame(['round_wood', 'diameter_class'], array_map(static fn (KeyFigure $figure) => $figure->key, $card), 'not sawn: class and round wood only');
            self::assertNull($card[0]->value);
            self::assertNull($card[0]->inserted);
            $texts[] = $card[0]->source;
        }
        self::assertSame(['Durchmesser fehlt', 'Länge fehlt', 'Durchmesser und Länge fehlen'], $texts);
    }

    public function testABeamWithoutCrossSectionMakesSawnTimberAndYieldNotCalculable(): void
    {
        $items = [self::stem('8', 34, 31), self::beam('8', 'A', 14.7, 14.7), self::beam('8', 'B'), self::beam('8', 'C', null, null, null)];

        $result = $this->stemFigures($items, '8');

        self::assertNull($result->sawnTimber->volume);
        self::assertNull($result->yield);
        self::assertSame([Missing::SawnTimber], $result->yieldMissing);
        $card = self::byKey($this->figures->stemCard($result, self::NAMES));
        self::assertSame('Querschnitt fehlt an Balken B, C; Länge fehlt an Balken C', $card['sawn_timber']->source);
        self::assertSame('Schnittholz fehlt', $card['yield']->source);
        self::assertNull($card['sawn_timber']->inserted);
        self::assertNull($card['yield']->inserted);
        self::assertNotNull($card['round_wood']->value);
    }

    public function testYieldNeedsRoundWoodToo(): void
    {
        $result = $this->stemFigures([self::stem('9', null, null), self::beam('9', 'A', 14.7, 14.7)], '9');
        self::assertSame([Missing::RoundWood], $result->yieldMissing);

        $result = $this->stemFigures([self::stem('9', null, null), self::beam('9', 'A')], '9');
        self::assertSame([Missing::SawnTimber, Missing::RoundWood], $result->yieldMissing);
        self::assertSame('Schnittholz und Rundholz fehlen', self::byKey($this->figures->stemCard($result, self::NAMES))['yield']->source);
    }

    public function testStemSawnWholeIsItsOwnPiece(): void
    {
        foreach ([self::stem('5', 34, 31, 4.1, false, 14.7, 14.7), self::stem('5', 34, 31, 4.1, true, 14.7, 14.7)] as $stem) {
            $sawn = $this->stemFigures([$stem], '5')->sawnTimber;

            self::assertTrue($sawn->wholeStem);
            self::assertCount(1, $sawn->pieces);
            self::assertEqualsWithDelta(0.147 * 0.147 * 4.1, $sawn->volume, 1e-9);
        }

        $card = self::byKey($this->figures->stemCard($this->stemFigures([self::stem('5', 34, 31, 4.1, false, 14.7, 14.7)], '5'), self::NAMES));
        self::assertSame('Stamm als Ganzes gesägt, 14,7 × 14,7 cm und 4,10 m', $card['sawn_timber']->source);
        self::assertSame('Breite × Höhe × Länge', $card['sawn_timber']->formula);
        self::assertSame('0,147 m × 0,147 m × 4,10 m', $card['sawn_timber']->inserted);

        $marked = self::byKey($this->figures->stemCard($this->stemFigures([self::stem('6', 34, 31, 4.1, true)], '6'), self::NAMES));
        self::assertSame('Querschnitt fehlt', $marked['sawn_timber']->source);
        self::assertSame('Schnittholz fehlt', $marked['yield']->source);
    }

    public function testAnUnsawnStemHasNoSawnTimberAndNoYield(): void
    {
        $result = $this->stemFigures([self::stem('7', 34, 31)], '7');

        self::assertNull($result->sawnTimber);
        self::assertNull($result->yield);
        self::assertSame([], $result->yieldMissing);
        self::assertSame(['round_wood', 'diameter_class'], array_map(static fn (KeyFigure $figure) => $figure->key, $this->figures->stemCard($result, self::NAMES)));
    }

    /** @return iterable<string, array{?float, ?float, ?float, string, ?string}> max, min, class from_cm, source, inserted */
    public static function diameterClassCases(): iterable
    {
        yield 'two diameters' => [40, 39, 40, 'aus 40 × 39 cm', '(40 + 39) ÷ 2 = 39,5 ≈ 40 cm'];
        yield 'rounded up at .5' => [33, 32, 32, 'aus 33 × 32 cm', '(33 + 32) ÷ 2 = 32,5 ≈ 33 cm'];
        yield 'kept below .5' => [32.4, 32.4, 32, 'aus 32,4 × 32,4 cm', '(32,4 + 32,4) ÷ 2 = 32,4 ≈ 32 cm'];
        yield 'one diameter' => [null, 31, 30, 'aus einem Durchmesser (31 cm)', '31 ≈ 31 cm'];
        yield 'one diameter at .5' => [31.5, 0, 32, 'aus einem Durchmesser (31,5 cm)', '31,5 ≈ 32 cm'];
        yield 'no diameter' => [null, null, null, 'Durchmesser fehlt', null];
    }

    #[DataProvider('diameterClassCases')]
    public function testTheMeanDiameterClassOfAStem(?float $max, ?float $min, ?float $from, string $source, ?string $inserted): void
    {
        // Every stem has it, processed or not, with or without length
        $card = self::byKey($this->figures->stemCard($this->stemFigures([self::stem('1', $max, $min, null)], '1'), self::NAMES));

        self::assertSame('diameter_class', array_key_last($card));
        $figure = $card['diameter_class'];
        self::assertSame(['Mittendurchmesser', 'cm', $from, $source, $inserted, null], [$figure->label, $figure->unit, $figure->value, $figure->source, $figure->inserted, $figure->note]);
        self::assertSame('(Durchmesser groß + Durchmesser klein) ÷ 2, auf ganze cm kaufmännisch gerundet (ab ,5 aufgerundet). Ist nur einer erfasst, zählt dieser.', $figure->formula);
    }

    public function testABeamHasNoDiameterClass(): void
    {
        $beam = $this->figures->beamCard($this->figures->piece(self::beam('104', 'A', 14.7, 14.7)), self::NAMES);

        self::assertSame(['sawn_timber'], array_map(static fn (KeyFigure $figure) => $figure->key, $beam));
    }

    public function testABeamHasOnlyItsOwnSawnTimber(): void
    {
        $beam = $this->figures->beamCard($this->figures->piece(self::beam('104', 'A', 14.7, 14.7)), self::NAMES);

        self::assertCount(1, $beam);
        self::assertSame(['sawn_timber', 'Schnittholz', 'aus 14,7 × 14,7 cm und 4,10 m', '0,147 m × 0,147 m × 4,10 m'], [$beam[0]->key, $beam[0]->label, $beam[0]->source, $beam[0]->inserted]);
        self::assertEqualsWithDelta(0.088597, $beam[0]->value, 1e-6);

        $missing = $this->figures->beamCard($this->figures->piece(self::beam('104', 'B', null, null, null)), self::NAMES)[0];
        self::assertNull($missing->value);
        self::assertSame('Querschnitt und Länge fehlen', $missing->source);
        self::assertSame('Länge fehlt', $this->figures->beamCard($this->figures->piece(self::beam('104', 'B', 14.7, 14.7, null)), self::NAMES)[0]->source);
    }

    public function testOnePassOverManyStems(): void
    {
        $items = [
            self::beam('2', 'B', 14.7, 14.7), // a beam before its stem, and the beams of two stems mixed
            self::stem('1', 40, 39),
            self::beam('1', 'A', 14.7, 14.7),
            self::stem('2', 30, 30),
            self::stem('3'),
            self::beam('2', 'A', 10.5, 14.7),
            self::beam('99', 'A', 14.7, 14.7), // its stem is not among the items
            self::stem('4', 20, 20, 3.6, true),
        ];

        /** @var array{1: StemFigures, 2: StemFigures, 3: StemFigures, 4: StemFigures} $all */
        $all = $this->figures->ofStems($items);

        self::assertSame(['1', '2', '3', '4'], array_map('strval', array_keys($all)), 'in the order of the stems');
        self::assertCount(1, $all['1']->sawnTimber->pieces);
        self::assertSame(['2-A', '2-B'], array_map(static fn ($piece) => $piece->tag, $all['2']->sawnTimber->pieces), 'beams by tag');
        self::assertEqualsWithDelta(0.105 * 0.147 * 4.1 + 0.147 * 0.147 * 4.1, $all['2']->sawnTimber->volume, 1e-9);
        self::assertNull($all['3']->sawnTimber);
        self::assertSame([Missing::Diameter], $all['3']->roundWood->missing);
        self::assertSame([Missing::CrossSection], $all['4']->sawnTimber->pieces[0]->missing);
        // The same stem alone gives the same result as in the crowd.
        self::assertEquals($all['2'], $this->stemFigures([$items[3], $items[5], $items[0]], '2'));
    }

    private static function unsawable(string $id, ?float $max = null, ?float $min = null): Measures
    {
        return new Measures($id, null, $id, $max, $min, 4.1, null, null, false, false, true);
    }

    /**
     * @param list<Measures> $items
     *
     * @return array<string, array{from_cm: int, to_cm: int, stems: int, not_sawable: int, yield: ?float, beams_per_stem_large: int|float|null, beams_per_stem_small: int|float|null}> rows by "from–to"
     */
    private function classes(array $items): array
    {
        $rows = $this->figures->diameterClasses($items, self::NAMES)['rows'];

        return array_combine(array_map(static fn (array $row) => "{$row['from_cm']}–{$row['to_cm']}", $rows), $rows);
    }

    public function testClassBoundaries(): void
    {
        self::assertSame(['32–34'], array_keys($this->classes([self::unsawable('1', 33.4, 33.4)])));
        self::assertSame(['34–36'], array_keys($this->classes([self::unsawable('1', 34.0, 34.0)])));
    }

    public function testTheMeanIsRoundedHalfUp(): void
    {
        // (31 + 32) ÷ 2 = 31,5 → 32 → 32–34 (the boundary is crossed); (35 + 32) ÷ 2 = 33,5 → 34 → 34–36
        self::assertSame(['32–34'], array_keys($this->classes([self::unsawable('1', 31, 32)])));
        self::assertSame(['34–36'], array_keys($this->classes([self::unsawable('1', 35, 32)])));
        // Below .5 stays down: (33 + 32) ÷ 2 = 32,5 is up, (32,4 + 32,4) ÷ 2 = 32,4 is not
        self::assertSame(['32–34'], array_keys($this->classes([self::unsawable('1', 32.4, 32.4)])));
        // Whole means unchanged; (34,7 + 33,3) ÷ 2 = 34 exactly, not 33,999…
        self::assertSame(['34–36'], array_keys($this->classes([self::unsawable('1', 34.7, 33.3)])));
    }

    public function testOneDiameterCountsAlone(): void
    {
        self::assertSame(['30–32'], array_keys($this->classes([self::unsawable('1', 31)])));
        self::assertSame(['32–34'], array_keys($this->classes([self::unsawable('1', 31.5)])), 'rounded half up like a mean');
        self::assertSame(['30–32'], array_keys($this->classes([self::unsawable('1', 0, 31)])), '0 is not measured');
    }

    public function testStemsWithoutDiameterAreCountedApartAndUnprocessedOnesNotAtAll(): void
    {
        $result = $this->figures->diameterClasses([self::unsawable('1'), self::stem('2', sawnMarked: true), self::stem('3', 40, 40)], self::NAMES);

        self::assertSame([], $result['rows']);
        self::assertSame(2, $result['without_diameter']);
    }

    public function testTheStemsWithoutDiameterAreExactlyThoseTheClassesCountApart(): void
    {
        $items = [self::unsawable('1'), self::stem('2', sawnMarked: true), self::stem('3', 40, 40), self::unsawable('4', 30), self::beam('2', 'A'), self::stem('5', sawnMarked: true, width: 14.7, height: 14.7)];

        $without = $this->figures->stemsWithoutDiameter($items);

        self::assertSame(['1', '2', '5'], array_map(static fn (Measures $stem) => $stem->id, $without));
        self::assertSame(\count($without), $this->figures->diameterClasses($items, self::NAMES)['without_diameter']);
    }

    public function testRangeWithEmptyClassesAndPerClassFigures(): void
    {
        $classes = $this->classes([
            self::stem('1', 40, 38), // sawn by its two beams
            self::beam('1', 'A', 14.7, 14.7),
            self::beam('1', 'B', 10.5, 14.7),
            self::stem('2', 32, 32, sawnMarked: true, width: 14.7, height: 14.7), // sawn whole: one beam
            self::stem('3', 33, 33, sawnMarked: true, width: 14.7, height: 14.7),
            self::unsawable('4', 32, 33), // not in yield and beams per stem
            self::unsawable('5', 30, 30), // a class with only an unsawable stem
        ]);

        self::assertSame(['30–32', '32–34', '34–36', '36–38', '38–40'], array_keys($classes));
        self::assertSame(['from_cm' => 30, 'to_cm' => 32, 'stems' => 1, 'not_sawable' => 1, 'yield' => null, 'beams_per_stem_large' => null, 'beams_per_stem_small' => null], $classes['30–32']);
        self::assertSame(['from_cm' => 34, 'to_cm' => 36, 'stems' => 0, 'not_sawable' => 0, 'yield' => null, 'beams_per_stem_large' => null, 'beams_per_stem_small' => null], $classes['34–36']);
        self::assertEquals([3, 1, 1, 0], [$classes['32–34']['stems'], $classes['32–34']['not_sawable'], $classes['32–34']['beams_per_stem_large'], $classes['32–34']['beams_per_stem_small']]);
        $round = static fn (float $diameter) => M_PI / 4 * $diameter * $diameter / 10000 * 4.1;
        self::assertEqualsWithDelta(2 * 0.147 * 0.147 * 4.1 / ($round(32) + $round(33)), $classes['32–34']['yield'], 1e-9, 'weighted by volume, without the unsawable stem');
        self::assertEquals([1, 1], [$classes['38–40']['beams_per_stem_large'], $classes['38–40']['beams_per_stem_small']], '14,7 × 14,7 is large, 10,5 × 14,7 small');
        self::assertEqualsWithDelta((0.147 * 0.147 + 0.105 * 0.147) / (0.40 * 0.38 * M_PI / 4), $classes['38–40']['yield'], 1e-9);
    }

    public function testBeamsAreLargeFromTwelveCmOnAndWithoutCrossSectionCountNowhere(): void
    {
        $classes = $this->classes([
            self::stem('1', 40, 40),
            self::beam('1', 'A', 12, 14),
            self::beam('1', 'B', 14, 11.9),
            self::beam('1', 'C', null, null), // no cross-section: neither large nor small
        ]);

        self::assertEquals([1, 1], [$classes['40–42']['beams_per_stem_large'], $classes['40–42']['beams_per_stem_small']]);
    }

    public function testTheNotesNameTheAttributes(): void
    {
        $notes = $this->figures->diameterClasses([], ['mid_diameter_max' => 'Durchmesser groß', 'mid_diameter_min' => 'Durchmesser klein', 'sawn_cross_section' => 'Gesägter Querschnitt'])['notes'];

        self::assertSame(['Stämme', 'Durchmesser', 'Klassen', 'Ausbeute', 'Balken je Stamm', 'Groß und klein', 'Nicht sägbar'], array_column($notes, 'term'));
        self::assertSame('(Durchmesser groß + Durchmesser klein) ÷ 2, auf ganze cm kaufmännisch gerundet (ab ,5 aufgerundet). Ist nur einer erfasst, zählt dieser.', $notes[1]['text']);
        self::assertSame('je 2 cm, z. B. 32–33 cm = 32 und 33 cm.', $notes[2]['text']);
    }
}
