<?php

namespace App\KeyFigures;

use App\Pile\PileEditor;

/**
 * The cards of the page "Polter" (PileCardSection in frontend/admin/src/api/contract.ts), one per pile with at least one stem, the newest pile first.
 * The sums and the yield are those of KeyFigures::totals(), the same definitions as the dashboard, only over the stems of one pile.
 * Beams belong to the pile of their stem. Nothing here asks the database.
 */
final class PileSections
{
    public function __construct(private readonly KeyFigures $figures)
    {
    }

    /**
     * @param list<Measures>             $items all stems and beams that are not voided
     * @param list<array<string, mixed>> $piles PileEditor::all(): the options of the attribute "source" with their master data
     * @param array<string, string>      $names attribute names by key, with source, sawn, unsawable and sawn_cross_section
     *
     * @return list<array<string, mixed>>
     */
    public function build(array $items, array $piles, array $names): array
    {
        $pieces = new StemPieces($items);
        $stemsOf = [];
        foreach ($pieces->stems() as $stem) {
            if (null !== $stem->pileId) {
                $stemsOf[$stem->pileId][] = $stem;
            }
        }

        // The ids of the options are UUIDv7, which start with the creation time: descending is the newest pile first
        usort($piles, static fn (array $a, array $b) => $b['id'] <=> $a['id']);

        $sections = [];
        foreach ($piles as $pile) {
            $stems = $stemsOf[$pile['id']] ?? [];
            if ([] === $stems) {
                continue;
            }
            $own = $stems;
            foreach ($stems as $stem) {
                array_push($own, ...$pieces->beamsOf($stem->id));
            }
            $figures = $this->figures->ofStems($own);
            $totals = $this->figures->totals($own, $figures);
            $sawnTimber = $totals->sawnTimber();
            $beams = ['large' => 0, 'small' => 0];
            foreach ($stems as $stem) {
                foreach ($figures[$stem->id]->sawnTimber->pieces ?? [] as $piece) {
                    if (null !== $size = KeyFigures::beamSize($piece)) {
                        ++$beams[$size];
                    }
                }
            }

            $sections[] = [
                'type' => 'pile',
                'key' => 'pile-'.$pile['id'],
                'label' => null === $pile['number'] ? $pile['label'] : PileEditor::label($pile['number'], $pile['location']),
                'notes' => $this->notes($names),
                'stems' => $totals->stems,
                'stacked_volume' => $pile['stacked_volume'],
                'latitude' => $pile['latitude'],
                'longitude' => $pile['longitude'],
                'progress' => ['sawn' => $totals->sawnStems, 'not_sawable' => $totals->unsawableStems, 'open' => $totals->stems - $totals->processed()],
                'sawn_timber_m3' => $totals->sawnStems > 0 ? $sawnTimber : null,
                'beams' => $beams,
                'size_labels' => ['large' => KeyFigures::LARGE_BEAM_LABEL, 'small' => KeyFigures::SMALL_BEAM_LABEL],
            ];
        }

        return $sections;
    }

    /**
     * @param array<string, string> $names
     *
     * @return list<array{term: string, text: string}>
     */
    private function notes(array $names): array
    {
        return [
            ['term' => 'Stämme', 'text' => \sprintf('Alle Stämme, bei denen %s auf diesen Polter steht, ohne Balken und ohne entfernte.', $names['source'])],
            ['term' => 'Fortschritt', 'text' => \sprintf('(gesägt + nicht sägbar) ÷ Stämme. Als gesägt zählt ein Stamm, wenn %s angehakt ist, Balken vorhanden sind oder %s erfasst ist. Nicht sägbar ist ein Stamm mit Häkchen bei %s, der nicht gesägt ist.', $names['sawn'], $names['sawn_cross_section'], $names['unsawable'])],
            ['term' => 'Ausbeute', 'text' => 'Die drei Kennzahlen zeigen, was von diesem Polter bisher gesägt ist: die Zahl der gesägten Balken je Größe (siehe Groß und klein) und das Schnittholz. Nicht sägbare Stämme gehen nicht ein.'],
            ['term' => 'Schnittholz', 'text' => \sprintf('Volumen der gesägten Balken in fm, je Stück %s.', KeyFigures::pieceFormula($names))],
            ['term' => 'Groß und klein', 'text' => \sprintf('Grundlage ist %s: Ist die kleinere Seite mindestens %d cm, ist der Balken %s, sonst %s. Ein Balken ohne lesbaren Querschnitt zählt weder als groß noch als klein.', $names['sawn_cross_section'], KeyFigures::LARGE_BEAM_MIN_SIDE_CM, KeyFigures::LARGE_BEAM_LABEL, KeyFigures::SMALL_BEAM_LABEL)],
        ];
    }
}
