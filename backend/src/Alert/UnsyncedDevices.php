<?php

namespace App\Alert;

use App\Api\Timestamp;
use Doctrine\DBAL\Connection;
use Symfony\Component\Uid\Uuid;

/** The dashboard section "unsynced_devices" (DashboardUnsyncedDevicesSection in frontend/admin/src/api/contract.ts). */
final class UnsyncedDevices
{
    public function __construct(private readonly Connection $connection)
    {
    }

    /**
     * Devices whose oldest unsynced entry or photo is more than 24 hours old, grouped by user. Ordered by that time, oldest first: the
     * users come in the order of their first device, so they are ordered by their oldest entry as well.
     *
     * @return ?array<string, mixed> null if no device is overdue
     */
    public function section(\DateTimeImmutable $now = new \DateTimeImmutable()): ?array
    {
        $rows = $this->connection->fetchAllAssociative(
            'SELECT d.install_id, d.label, d.pending_entries, d.pending_photos, d.oldest_pending_at, d.last_synced_at, u.id AS user_id, u.name
             FROM devices d JOIN users u ON u.id = d.user_id
             WHERE d.oldest_pending_at < :limit
             ORDER BY d.oldest_pending_at, d.install_id',
            ['limit' => $now->setTimezone(new \DateTimeZone('UTC'))->modify('-24 hours')->format('Y-m-d H:i:s')],
        );
        if ([] === $rows) {
            return null;
        }

        $users = [];
        foreach ($rows as $row) {
            $users[$row['user_id']] ??= ['name' => $row['name'], 'devices' => []];
            $users[$row['user_id']]['devices'][] = [
                'install_id' => Uuid::fromBinary($row['install_id'])->toRfc4122(),
                'label' => $row['label'],
                'pending_entries' => (int) $row['pending_entries'],
                'pending_photos' => (int) $row['pending_photos'],
                'oldest_pending_at' => self::time($row['oldest_pending_at']),
                'last_synced_at' => null === $row['last_synced_at'] ? null : self::time($row['last_synced_at']),
            ];
        }

        return [
            'type' => 'unsynced_devices',
            'key' => 'unsynced_devices',
            'label' => 'Länger nicht synchronisiert',
            'description' => 'Daten liegen seit über 24 Stunden nur auf diesen Geräten.',
            'users' => array_values($users),
        ];
    }

    private static function time(string $value): string
    {
        return Timestamp::format(new \DateTimeImmutable($value, new \DateTimeZone('UTC')));
    }
}
