<?php

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Bridge\Doctrine\Types\UuidType;
use Symfony\Component\Uid\Uuid;

/**
 * One installation of the app (one phone), current state only, no history. Written by DeviceRegistry with a plain upsert
 * (concurrent requests of a new device must not collide), so the ORM only describes the table; the row is never loaded as an entity.
 */
#[ORM\Entity(readOnly: true)]
#[ORM\Table(name: 'devices')]
#[ORM\Index(name: 'idx_devices_oldest_pending', columns: ['oldest_pending_at'])]
class Device
{
    /**
     * @param Uuid                $installId       generated on the device (X-Install-Id), new when its data is gone
     * @param ?string             $label           readable description from the app ("SM-A515F, Android 13, Chrome"), at most 80 characters
     * @param ?\DateTimeImmutable $lastSyncedAt    the last successful POST /api/sync or photo upload
     * @param ?\DateTimeImmutable $oldestPendingAt server time minus the age the device reported for its oldest unsynced entry or photo; null = nothing pending
     */
    public function __construct(
        #[ORM\Id]
        #[ORM\Column(type: UuidType::NAME)]
        public readonly Uuid $installId,
        #[ORM\ManyToOne]
        #[ORM\JoinColumn(name: 'user_id', nullable: false)]
        public readonly User $user,
        #[ORM\Column(length: 80, nullable: true)]
        public readonly ?string $label,
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
        public readonly \DateTimeImmutable $firstSeenAt,
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
        public readonly \DateTimeImmutable $lastSeenAt,
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
        public readonly ?\DateTimeImmutable $lastSyncedAt,
        #[ORM\Column(options: ['unsigned' => true])]
        public readonly int $pendingEntries,
        #[ORM\Column(options: ['unsigned' => true])]
        public readonly int $pendingPhotos,
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
        public readonly ?\DateTimeImmutable $oldestPendingAt,
    ) {
    }
}
