<?php

namespace App\Tests\KeyFigures;

use App\KeyFigures\DashboardCards;
use App\KeyFigures\DashboardWeeks;
use App\KeyFigures\KeyFigures;
use App\KeyFigures\Measures;
use PHPUnit\Framework\TestCase;

/** The charts "Bearbeitete Stämme pro Woche" and "Gesägte Balken pro Woche" on Measures alone: no database, no HTTP. */
class DashboardWeeksTest extends TestCase
{
    private const NAMES = [
        'source' => 'Polternummer', 'sawn' => 'Gesägt', 'unsawable' => 'Nicht sägbar', 'sawn_cross_section' => 'Gesägter Querschnitt',
        'mid_diameter_max' => 'Durchmesser groß', 'mid_diameter_min' => 'Durchmesser klein', 'length' => 'Länge',
    ];

    /**
     * @param list<Measures> $items
     *
     * @return array{array<string, mixed>, array<string, mixed>} the sections "weekly_stems" and "weekly_beams"
     */
    private function sections(array $items, string $now = '2026-11-21 12:00:00 Europe/Berlin'): array
    {
        return (new DashboardWeeks(new KeyFigures()))->build($items, new \DateTimeImmutable($now));
    }

    private static function stem(string $id, string $pile = 'p1', ?float $max = 30, ?float $min = 30, bool $unsawable = false, ?string $sawnAt = null, ?float $width = null, ?float $height = null, ?string $unsawableAt = null): Measures
    {
        return new Measures($id, null, $id, $max, $min, 4.0, $width, $height, null !== $width, null !== $sawnAt && null === $width, $unsawable || null !== $unsawableAt, $pile, new \DateTimeImmutable('2026-10-01 UTC'),
            null === $sawnAt ? null : new \DateTimeImmutable($sawnAt), null === $unsawableAt ? null : new \DateTimeImmutable($unsawableAt));
    }

    private static function beam(string $stem, string $letter, string $createdAt, ?float $width = 14.7, ?float $height = 14.7): Measures
    {
        return new Measures("$stem-$letter", $stem, "$stem-$letter", null, null, 4.0, $width, $height, null !== $width, false, false, null, new \DateTimeImmutable($createdAt));
    }

    /**
     * @param array<string, mixed> $section
     *
     * @return list<array{string, int, int}>
     */
    private static function beamRows(array $section): array
    {
        return array_map(static fn (array $week) => [$week['week_start'], $week['large'], $week['small']], $section['weeks']);
    }

    /**
     * @param array<string, mixed> $section
     *
     * @return list<array{string, int}>
     */
    private static function stemRows(array $section): array
    {
        return array_map(static fn (array $week) => [$week['week_start'], $week['stems']], $section['weeks']);
    }

    /**
     * One stem sawn in each of the weeks starting on the given Mondays (Berlin).
     *
     * @return list<Measures>
     */
    private static function oneAWeek(string ...$mondays): array
    {
        return array_map(static fn (string $monday) => self::stem("s$monday", sawnAt: "$monday 10:00:00 Europe/Berlin"), $mondays);
    }

    public function testBothSectionsCarryTheSameWeeksAndTheirTitles(): void
    {
        [$stems, $beams] = $this->sections([self::stem('1'), self::beam('1', 'A', '2026-11-10 10:00:00 UTC')]);

        self::assertSame(['weekly_stems', 'weekly_beams'], [$stems['type'], $beams['type']]);
        self::assertSame(['weekly_stems', 'weekly_beams'], [$stems['key'], $beams['key']]);
        self::assertSame(['Bearbeitete Stämme pro Woche', 'Gesägte Balken pro Woche'], [$stems['label'], $beams['label']]);
        self::assertSame($stems['weeks'], $beams['weeks']);
        self::assertSame(['large' => '14×14 (groß)', 'small' => '10×14 (klein)'], $beams['size_labels']);
    }

    public function testWithoutAProcessedStemOrABeamThereAreNoWeeksAndNoAverage(): void
    {
        foreach ($this->sections([self::stem('1'), self::stem('2')]) as $section) {
            self::assertSame([], $section['weeks']);
            self::assertNull($section['average_per_week']);
        }
    }

    public function testWeeksRunFromTheFirstBeamToTheCurrentWeekWithGapsAsZero(): void
    {
        // Now is Saturday 21 Nov 2026, the current week starts Monday 16 Nov.
        $items = [
            self::stem('1'),
            self::beam('1', 'A', '2026-10-28 10:00:00 UTC'),            // week of 26 Oct, large
            self::beam('1', 'B', '2026-10-30 10:00:00 UTC', 10.5, 14.7), // same week, small
            self::beam('1', 'C', '2026-11-12 10:00:00 UTC'),            // week of 9 Nov
            self::beam('1', 'E', '2026-11-13 10:00:00 UTC'),
            self::beam('1', 'D', '2026-11-16 09:00:00 UTC'),            // the current week
        ];

        [, $beams] = $this->sections($items);

        self::assertSame([['2026-10-26', 1, 1], ['2026-11-02', 0, 0], ['2026-11-09', 2, 0], ['2026-11-16', 1, 0]], self::beamRows($beams));
        self::assertSame(4 / 3, $beams['average_per_week'], 'the current week does not count, the empty one does');
    }

    public function testStemsAndBeamsOfAllPilesAreAddedUp(): void
    {
        $items = [
            self::stem('1', 'p1'), self::beam('1', 'A', '2026-11-04 10:00:00 UTC'), self::beam('1', 'B', '2026-11-05 10:00:00 UTC', 10.5, 14.7),
            self::stem('2', 'p2'), self::beam('2', 'A', '2026-11-04 10:00:00 UTC'),
            self::stem('3', 'p3', sawnAt: '2026-11-05 09:00:00 UTC', width: 14.7, height: 14.7),
            self::stem('4', 'unknown', unsawable: true, unsawableAt: '2026-11-18 09:00:00 UTC'),
        ];

        [$stems, $beams] = $this->sections($items);

        self::assertSame([['2026-11-02', 3, 1], ['2026-11-09', 0, 0], ['2026-11-16', 0, 0]], self::beamRows($beams));
        self::assertSame([['2026-11-02', 3], ['2026-11-09', 0], ['2026-11-16', 1]], self::stemRows($stems));
    }

    public function testTheWeekIsTheOneOfBerlinAndTheWeekEndsOnSunday(): void
    {
        $items = [
            self::stem('1'),
            self::beam('1', 'A', '2026-11-08 23:30:00 UTC'), // Monday 9 Nov 00:30 in Berlin
            self::beam('1', 'B', '2026-11-08 22:30:00 UTC'), // Sunday 8 Nov 23:30 in Berlin
        ];

        self::assertSame([['2026-11-02', 1, 0], ['2026-11-09', 1, 0], ['2026-11-16', 0, 0]], self::beamRows($this->sections($items)[1]));
    }

    public function testTheYearEndHasWeek53AndTheNextWeekStartsInJanuary(): void
    {
        // 2026 has 53 ISO weeks: KW 52 starts on 21 Dec, KW 53 on 28 Dec, KW 1 of 2027 on 4 Jan.
        $items = [
            self::stem('1'),
            self::beam('1', 'A', '2026-12-16 10:00:00 UTC'),
            self::beam('1', 'B', '2026-12-31 10:00:00 UTC'),
            self::beam('1', 'C', '2027-01-02 10:00:00 UTC', 10.5, 14.7),
        ];

        [, $beams] = $this->sections($items, '2027-01-05 12:00:00 Europe/Berlin');

        self::assertSame([['2026-12-14', 1, 0], ['2026-12-21', 0, 0], ['2026-12-28', 1, 1], ['2027-01-04', 0, 0]], self::beamRows($beams));
        self::assertSame(1.0, $beams['average_per_week']);
    }

    public function testWithoutACompletedWeekThereIsNoAverage(): void
    {
        [$stems, $beams] = $this->sections([self::stem('1'), self::beam('1', 'A', '2026-11-17 10:00:00 UTC')]);

        self::assertSame([['2026-11-16', 1, 0]], self::beamRows($beams));
        self::assertSame([['2026-11-16', 1]], self::stemRows($stems));
        self::assertNull($beams['average_per_week']);
        self::assertNull($stems['average_per_week']);
    }

    public function testAStemSawnWholeCountsOnceInTheWeekItsCheckmarkWasRecorded(): void
    {
        $items = [
            self::stem('1', sawnAt: '2026-11-03 09:00:00 UTC', width: null),                // checkmark only: no cross-section, in neither size
            self::stem('2', sawnAt: '2026-11-04 09:00:00 UTC', width: 14.7, height: 14.7),  // cross-section: counts by the time recorded
            self::stem('3', sawnAt: '2026-11-18 09:00:00 UTC', width: 10.5, height: 14.7),
        ];

        [, $beams] = $this->sections($items);

        self::assertSame([['2026-11-02', 1, 0], ['2026-11-09', 0, 0], ['2026-11-16', 0, 1]], self::beamRows($beams));
    }

    public function testADateAfterTheCurrentWeekCountsInTheCurrentWeek(): void
    {
        [, $beams] = $this->sections([self::stem('1'), self::beam('1', 'A', '2026-12-24 10:00:00 UTC')]);

        self::assertSame([['2026-11-16', 1, 0]], self::beamRows($beams));
    }

    public function testProcessedStemsCountInTheWeekOfTheirProcessingAndAStemWithoutATimeInNone(): void
    {
        $items = [
            self::stem('1'), self::beam('1', 'A', '2026-11-04 10:00:00 UTC'), self::beam('1', 'B', '2026-11-18 10:00:00 UTC'), // first beam: week of 2 Nov, two beams in two weeks
            self::stem('2', sawnAt: '2026-11-18 09:00:00 UTC', width: 14.7, height: 14.7),                                    // sawn whole: current week
            self::stem('3', unsawable: true),                                                                                  // processed, but no time: in no week
            self::stem('4'),                                                                                                   // not processed
        ];

        [$stems] = $this->sections($items);

        self::assertSame([['2026-11-02', 1], ['2026-11-09', 0], ['2026-11-16', 1]], self::stemRows($stems));
        self::assertSame(1 / 2, $stems['average_per_week'], 'the current week does not count, the empty one does');
    }

    public function testTheWeeksStartWithTheFirstProcessedStemEvenIfABeamComesLater(): void
    {
        $items = [self::stem('2', sawnAt: '2026-11-04 09:00:00 UTC', width: 14.7, height: 14.7), self::stem('3', unsawableAt: '2026-10-28 10:00:00 UTC')];

        [$stems, $beams] = $this->sections($items);

        self::assertSame([['2026-10-26', 0, 0], ['2026-11-02', 1, 0], ['2026-11-09', 0, 0], ['2026-11-16', 0, 0]], self::beamRows($beams));
        self::assertSame([1, 1, 0, 0], array_column($stems['weeks'], 'stems'));
    }

    public function testTheAverageIsTheMeanOfTheLastFourCompletedWeeks(): void
    {
        // Seven weeks from 5 Oct with 1, 2, 3, 4, 5, 6, 7 stems, the last is the current one; only the four before it (19 Oct to 15 Nov) count: (3 + 4 + 5 + 6) ÷ 4
        $items = [];
        foreach ([1, 2, 3, 4, 5, 6, 7] as $index => $count) {
            $monday = (new \DateTimeImmutable('2026-10-05'))->modify("+$index weeks")->format('Y-m-d');
            for ($n = 0; $n < $count; ++$n) {
                $items[] = self::stem("$monday-$n", sawnAt: "$monday 10:00:00 Europe/Berlin");
            }
        }

        [$stems] = $this->sections($items);

        self::assertSame(7, \count($stems['weeks']));
        self::assertSame(4.5, $stems['average_per_week']);
    }

    public function testTheAverageStartsWithTheFirstWeekOfItsOwnSeries(): void
    {
        // The beam is from the week before the stem was marked sawn: the beams start in KW 45, the stems in KW 46, like the tempo
        $items = [self::stem('1', sawnAt: '2026-11-11 10:00:00 UTC'), self::beam('1', 'A', '2026-11-04 10:00:00 UTC')];

        [$stems, $beams] = $this->sections($items);

        self::assertSame([['2026-11-02', 0], ['2026-11-09', 1], ['2026-11-16', 0]], self::stemRows($stems));
        self::assertSame(1.0, $stems['average_per_week']);
        self::assertSame(0.5, $beams['average_per_week']);
    }

    public function testTheAverageOfTheStemsIsTheTempoOnTheDashboard(): void
    {
        $now = new \DateTimeImmutable('2026-11-21 12:00:00 Europe/Berlin');
        $cases = [
            'two completed weeks' => [
                self::stem('1'), self::beam('1', 'A', '2026-11-03 10:00:00 UTC'),
                self::stem('2', sawnAt: '2026-11-04 09:00:00 UTC', width: 14.7, height: 14.7),
                self::stem('3'), self::beam('3', 'A', '2026-11-12 10:00:00 UTC'), self::beam('3', 'B', '2026-11-13 10:00:00 UTC'),
                self::stem('4', sawnAt: '2026-11-17 09:00:00 UTC', width: 14.7, height: 14.7), // the current week: not in the tempo
                self::stem('5', unsawableAt: '2026-11-10 10:00:00 UTC'),
            ],
            'more than four completed weeks' => [...self::oneAWeek('2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26', '2026-11-02', '2026-11-09'), self::stem('x', sawnAt: '2026-11-09 10:00:00 UTC', width: 14.7, height: 14.7)],
            'a beam before the first processed stem' => [self::stem('1'), self::beam('1', 'A', '2026-10-20 10:00:00 UTC'), self::stem('2', sawnAt: '2026-11-04 10:00:00 UTC', width: 14.7, height: 14.7)],
        ];

        foreach ($cases as $name => $items) {
            $tempo = array_column((new DashboardCards(new KeyFigures()))->build($items, [], self::NAMES, $now)[0]['cards'], null, 'key')['tempo'];
            $average = $this->sections($items)[0]['average_per_week'];

            self::assertSame($tempo['value'], number_format($average, 1, ',', ''), $name);
        }
    }
}
