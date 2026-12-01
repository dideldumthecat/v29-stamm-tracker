<?php

namespace App\KeyFigures;

/**
 * The sections "Bearbeitete Stämme pro Woche" and "Gesägte Balken pro Woche" of the dashboard (DashboardWeeksSection in
 * frontend/admin/src/api/contract.ts), over all stems and beams that are not voided. Both carry the same weeks; the chart picks its series.
 * Nothing here asks the database.
 */
final class DashboardWeeks
{
    private const TIMEZONE = 'Europe/Berlin';
    /** The average is the mean of at most this many completed weeks (the rule of the card "Tempo", see DashboardCards). */
    private const AVERAGE_WEEKS = 4;

    public function __construct(private readonly KeyFigures $figures)
    {
    }

    /**
     * Per ISO week (Monday to Sunday, Europe/Berlin), from the first week with a processed stem or a sawn beam to the current one, empty weeks with 0:
     * the sawn beams by size, and the processed stems.
     * A beam counts in the week it was created, a stem sawn whole in the week "sawn" was first recorded as yes (else its cross-section was recorded).
     * A processed stem counts in the week of StemPieces::processedAt() (the rule of the tempo), none without such a time.
     * A date after the current week (a device with the wrong clock) counts in the current week.
     * A beam without a readable cross-section opens its week but counts as neither large nor small.
     *
     * @param list<Measures>     $items all stems and beams that are not voided
     * @param \DateTimeImmutable $now   decides which week is the current one
     *
     * @return array{array<string, mixed>, array<string, mixed>} the sections "weekly_stems" and "weekly_beams"
     */
    public function build(array $items, \DateTimeImmutable $now): array
    {
        $pieces = new StemPieces($items);
        $figures = $this->figures->ofStems($items);
        $current = self::monday($now);
        $counts = [];
        $add = static function (?\DateTimeImmutable $at, ?string $size, bool $stem = false) use (&$counts, $current): void {
            if (null === $at) {
                return;
            }
            $week = min(self::monday($at), $current);
            $counts[$week] ??= ['large' => 0, 'small' => 0, 'stems' => 0];
            if (null !== $size) {
                ++$counts[$week][$size];
            }
            if ($stem) {
                ++$counts[$week]['stems'];
            }
        };
        foreach ($pieces->stems() as $stem) {
            $sawn = $figures[$stem->id]->sawnTimber;
            if ($figures[$stem->id]->isSawn() || $stem->unsawableMarked) {
                $add($pieces->processedAt($stem), null, true);
            }
            if (null === $sawn) {
                continue;
            }
            if ($sawn->wholeStem) {
                $add($stem->sawnAt, KeyFigures::beamSize($sawn->pieces[0]));
                continue;
            }
            foreach ($pieces->beamsOf($stem->id) as $beam) {
                $add($beam->createdAt, KeyFigures::beamSize($this->figures->piece($beam)));
            }
        }

        $weeks = [];
        if ([] !== $counts) {
            ksort($counts);
            for ($day = new \DateTimeImmutable(array_key_first($counts), new \DateTimeZone(self::TIMEZONE)); ($start = $day->format('Y-m-d')) <= $current; $day = $day->modify('+1 week')) {
                $weeks[] = ['week_start' => $start, ...($counts[$start] ?? ['large' => 0, 'small' => 0, 'stems' => 0])];
            }
        }
        $sizes = ['large' => KeyFigures::LARGE_BEAM_LABEL, 'small' => KeyFigures::SMALL_BEAM_LABEL];

        return [
            ['type' => 'weekly_stems', 'key' => 'weekly_stems', 'label' => 'Bearbeitete Stämme pro Woche', 'weeks' => $weeks, 'average_per_week' => self::average($weeks, static fn (array $week) => $week['stems']), 'size_labels' => $sizes],
            ['type' => 'weekly_beams', 'key' => 'weekly_beams', 'label' => 'Gesägte Balken pro Woche', 'weeks' => $weeks, 'average_per_week' => self::average($weeks, static fn (array $week) => $week['large'] + $week['small']), 'size_labels' => $sizes],
        ];
    }

    /**
     * The mean over the last AVERAGE_WEEKS completed weeks (the last week is the current one and does not count), as the tempo does it:
     * weeks before the first one with a count do not belong, so fewer weeks since then are the mean over those. null if there is none.
     *
     * @param list<array{week_start: string, large: int, small: int, stems: int}>          $weeks
     * @param callable(array{week_start: string, large: int, small: int, stems: int}): int $count
     */
    private static function average(array $weeks, callable $count): ?float
    {
        $counts = array_map($count, \array_slice($weeks, 0, -1));
        $first = array_find_key($counts, static fn (int $value) => $value > 0);
        if (null === $first) {
            return null;
        }
        $window = \array_slice(\array_slice($counts, $first), -self::AVERAGE_WEEKS);

        return array_sum($window) / \count($window);
    }

    /** The Monday (YYYY-MM-DD) of the ISO week the time falls into, by the calendar of Berlin. */
    private static function monday(\DateTimeImmutable $at): string
    {
        return $at->setTimezone(new \DateTimeZone(self::TIMEZONE))->modify('monday this week')->format('Y-m-d');
    }
}
