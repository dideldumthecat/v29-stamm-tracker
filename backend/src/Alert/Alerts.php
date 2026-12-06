<?php

namespace App\Alert;

use App\KeyFigures\KeyFigures;
use App\KeyFigures\Measures;

/**
 * The alert sections at the top of the dashboard (DashboardAlertSection in frontend/admin/src/api/contract.ts), in a fixed order.
 * An alert without a hit has no section.
 */
final class Alerts
{
    public function __construct(private readonly UnsyncedDevices $unsynced, private readonly KeyFigures $figures)
    {
    }

    /**
     * @param list<Measures> $measures all stems and beams that are not voided, as the dashboard has loaded them
     *
     * @return list<array<string, mixed>>
     */
    public function sections(array $measures, \DateTimeImmutable $now): array
    {
        return array_values(array_filter([
            $this->unsynced->section($now),
            $this->missingMidDiameter($measures),
        ]));
    }

    /**
     * Processed stems without a mid diameter: the stems the table "Stämme nach Mittendurchmesser" counts as "ohne Durchmesser".
     * Ordered by tag, stems without one last.
     *
     * @param list<Measures> $measures
     *
     * @return ?array<string, mixed>
     */
    private function missingMidDiameter(array $measures): ?array
    {
        $stems = $this->figures->stemsWithoutDiameter($measures);
        if ([] === $stems) {
            return null;
        }
        usort($stems, static fn (Measures $a, Measures $b) => [null === $a->tag, (int) $a->tag] <=> [null === $b->tag, (int) $b->tag]);
        $count = \count($stems);

        return [
            'type' => 'missing_mid_diameter',
            'key' => 'missing_mid_diameter',
            'label' => 'Mittendurchmesser fehlt',
            'description' => 1 === $count
                ? '1 bearbeiteter Stamm (gesägt oder nicht sägbar) ohne Mittendurchmesser.'
                : "$count bearbeitete Stämme (gesägt oder nicht sägbar) ohne Mittendurchmesser.",
            'stems' => array_map(static fn (Measures $stem) => ['tag' => $stem->tag], $stems),
        ];
    }
}
