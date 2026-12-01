<?php

namespace App\KeyFigures;

use App\Entity\TimberItem;
use App\Pile\PileEditor;
use Doctrine\ORM\EntityManagerInterface;

/** PileCardsResponse in frontend/admin/src/api/contract.ts: loads every item that is not voided and lets PileSections build the cards. */
final class PileCards
{
    public function __construct(private readonly EntityManagerInterface $em, private readonly MeasureLoader $loader, private readonly PileEditor $piles, private readonly PileSections $sections)
    {
    }

    /**
     * @return array{sections: list<array<string, mixed>>}
     *
     * @throws \RuntimeException if an attribute the figures need does not exist
     */
    public function build(): array
    {
        [$measures, $names] = $this->loader->load($this->em->getRepository(TimberItem::class)->findBy(['voidedAt' => null]));

        return ['sections' => $this->sections->build($measures, $this->piles->all(), $names)];
    }
}
