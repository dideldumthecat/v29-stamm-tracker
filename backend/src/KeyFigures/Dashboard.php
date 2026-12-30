<?php

namespace App\KeyFigures;

use App\Alert\Alerts;
use App\Api\Timestamp;
use App\Entity\TimberItem;
use App\Pile\PileEditor;
use Doctrine\ORM\EntityManagerInterface;

/** DashboardResponse in frontend/admin/src/api/contract.ts: loads every item that is not voided and lets KeyFigures add up. */
final class Dashboard
{
    public function __construct(private readonly EntityManagerInterface $em, private readonly MeasureLoader $loader, private readonly KeyFigures $figures, private readonly PileEditor $piles, private readonly DashboardCards $cards, private readonly DashboardWeeks $weeks, private readonly Alerts $alerts)
    {
    }

    /**
     * @param bool               $withAlerts false for visitors: the alerts are then not computed at all
     * @param \DateTimeImmutable $now        decides the current week and the start of the forecast
     *
     * @return array{last_sync_at: ?string, sections: list<array<string, mixed>>}
     *
     * @throws \RuntimeException if an attribute the figures need does not exist
     */
    public function build(bool $withAlerts, \DateTimeImmutable $now = new \DateTimeImmutable()): array
    {
        [$measures, $names] = $this->loader->load($this->em->getRepository(TimberItem::class)->findBy(['voidedAt' => null]));
        // Server time of the last thing a phone brought in: an event or a photo (photos are uploaded apart from the sync). Rejected syncs do not count.
        $last = $this->em->getConnection()->fetchOne('SELECT MAX(at) FROM (SELECT MAX(received_at) AS at FROM timber_item_events UNION ALL SELECT MAX(uploaded_at) FROM photos) AS latest');

        $cards = $this->cards->build($measures, $this->piles->all(), $names, $now);
        $weeks = $this->weeks->build($measures, $now);

        return [
            'last_sync_at' => \is_string($last) ? Timestamp::format(new \DateTimeImmutable($last, new \DateTimeZone('UTC'))) : null,
            'sections' => [
                // First: the alerts, each only if it has a hit
                ...($withAlerts ? $this->alerts->sections($measures, $now) : []),
                // Each chart stands directly below the cards of its section: the stems below "Rundholz", the beams below "Schnittholz"
                $cards[0],
                $weeks[0],
                $cards[1],
                $weeks[1],
                ['type' => 'diameter_classes', 'key' => 'stems_by_diameter', 'label' => 'Stämme nach Mittendurchmesser', ...$this->figures->diameterClasses($measures, $names)],
            ],
        ];
    }
}
