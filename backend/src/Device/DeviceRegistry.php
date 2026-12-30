<?php

namespace App\Device;

use App\Entity\User;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\ParameterType;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Uid\Uuid;

/**
 * Keeps the table "devices" up to date from the headers of every app request (X-Install-Id, X-Pending-*, X-Oldest-Pending-Age-Min,
 * X-Device-Label in frontend/shared/contract.ts). Requests without a valid X-Install-Id (older app versions), without a user and
 * the administration's (/api/admin/, /api/insights/) change nothing.
 */
final class DeviceRegistry
{
    private const LABEL_LENGTH = 80;
    // Ten years in minutes; anything larger is a wrong clock or garbage, not an age.
    private const MAX_AGE_MINUTES = 5_256_000;
    private const FORMAT = 'Y-m-d H:i:s';

    public function __construct(private readonly Connection $connection)
    {
    }

    public function record(Request $request, Response $response, \DateTimeImmutable $now = new \DateTimeImmutable()): void
    {
        $user = $request->attributes->get('user');
        $installId = (string) $request->headers->get('X-Install-Id');
        if (!$user instanceof User || !Uuid::isValid($installId) || str_starts_with($request->getPathInfo(), '/api/admin/') || str_starts_with($request->getPathInfo(), '/api/insights/')) {
            return;
        }

        $now = $now->setTimezone(new \DateTimeZone('UTC'));
        $age = $this->count($request, 'X-Oldest-Pending-Age-Min', self::MAX_AGE_MINUTES);
        $label = mb_substr(trim((string) $request->headers->get('X-Device-Label')), 0, self::LABEL_LENGTH);
        $synced = $response->isSuccessful() && $request->isMethod('POST') && \in_array($request->getPathInfo(), ['/api/sync', '/api/photos'], true);

        // last_synced_at keeps its value unless this request is a successful upload (VALUES(): the one just offered).
        $this->connection->executeStatement(
            'INSERT INTO devices (install_id, user_id, label, first_seen_at, last_seen_at, last_synced_at, pending_entries, pending_photos, oldest_pending_at)
             VALUES (:id, :user, :label, :now, :now, :synced, :entries, :photos, :oldest)
             ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), label = VALUES(label), last_seen_at = VALUES(last_seen_at),
                 last_synced_at = COALESCE(VALUES(last_synced_at), last_synced_at), pending_entries = VALUES(pending_entries),
                 pending_photos = VALUES(pending_photos), oldest_pending_at = VALUES(oldest_pending_at)',
            [
                'id' => Uuid::fromString($installId)->toBinary(),
                'user' => $user->id->toBinary(),
                'label' => '' === $label ? null : $label,
                'now' => $now->format(self::FORMAT),
                'synced' => $synced ? $now->format(self::FORMAT) : null,
                'entries' => $this->count($request, 'X-Pending-Entries') ?? 0,
                'photos' => $this->count($request, 'X-Pending-Photos') ?? 0,
                'oldest' => null === $age ? null : $now->modify(\sprintf('-%d minutes', $age))->format(self::FORMAT),
            ],
            ['id' => ParameterType::BINARY, 'user' => ParameterType::BINARY],
        );
    }

    private function count(Request $request, string $header, int $max = \PHP_INT_MAX): ?int
    {
        $value = filter_var($request->headers->get($header), \FILTER_VALIDATE_INT, ['options' => ['min_range' => 0, 'max_range' => $max]]);

        return false === $value ? null : $value;
    }
}
