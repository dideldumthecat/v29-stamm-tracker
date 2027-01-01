<?php

namespace App\Activity;

use App\Api\Timestamp;
use App\Command\StemSelection;
use App\Entity\Attribute;
use App\Entity\AttributeOption;
use App\Entity\AttributeType;
use App\Report\ValueText;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Uid\Uuid;

/**
 * ActivityResponse in frontend/admin/src/api/contract.ts: who recorded what and when, newest first.
 * For visitors the user's group stands in for the user everywhere (`$byGroup`), so "who" is a group there,
 * and the history of the sponsor name is left out (see `hiddenFromVisitors`).
 *
 * Works in two steps so a page stays cheap with tens of thousands of events: all events matching the filter are read
 * with a few small columns and grouped into entries; only the events of the entries on the requested page are read in full.
 */
final class ActivityLog
{
    public const PAGE_SIZE = 50;
    /** Key of the attribute "Patenname": visitors see its current value, not who was named before. */
    private const SPONSOR_NAME_KEY = 'sponsor_name';
    /**
     * An entry is a run of events from one person. SyncController stamps the events of one sync
     * microseconds apart, so a gap of a second starts a new entry.
     */
    private const MAX_GAP_MICROSECONDS = 1_000_000;
    private const DB_FORMAT = 'Y-m-d H:i:s.u';

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly StemSelection $selection,
    ) {
    }

    /**
     * @param string|null $from    first day (German time), inclusive
     * @param string|null $to      last day (German time), inclusive
     * @param string|null $user    one user id or several, separated by commas
     * @param string|null $tags    parts separated by commas: a number (104) or a range (100-120) as for the console commands, which also
     *                             match the beams of the stems; a beam tag (104-A, 104a, 104A) matches only that beam
     * @param string|null $before  cursor of the last entry of the previous page
     * @param bool        $byGroup the visitor view: group ids and names instead of user ids and names, `$user` takes group ids
     *
     * @return array<string, mixed> see ActivityPage in frontend/admin/src/api/contract.ts
     *
     * @throws \InvalidArgumentException with a message for the client if a filter is malformed
     */
    public function page(?string $from, ?string $to, ?string $user, ?string $tags, ?string $before, bool $byGroup): array
    {
        $where = ['1 = 1'];
        $params = [];
        $types = [];
        $berlin = new \DateTimeZone('Europe/Berlin');
        foreach (['from' => [$from, '>=', '+0 day'], 'to' => [$to, '<', '+1 day']] as $name => [$day, $operator, $shift]) {
            if (null === $day) {
                continue;
            }
            $date = \DateTimeImmutable::createFromFormat('!Y-m-d', $day, $berlin);
            if (!$date || $date->format('Y-m-d') !== $day) {
                throw new \InvalidArgumentException(\sprintf('%s must be a date like 2026-10-31.', $name));
            }
            $where[] = "received_at $operator :$name";
            $params[$name] = $date->modify($shift)->setTimezone(new \DateTimeZone('UTC'))->format(self::DB_FORMAT);
        }
        if (null !== $user) {
            $ids = [];
            foreach (explode(',', $user) as $id) {
                if (!Uuid::isValid($id = trim($id))) {
                    throw new \InvalidArgumentException('user must be one or more UUIDs separated by commas.');
                }
                $ids[Uuid::fromString($id)->toRfc4122()] = Uuid::fromString($id)->toBinary();
            }
            $where[] = $byGroup ? 'user_id IN (SELECT id FROM users WHERE group_id IN (:users))' : 'user_id IN (:users)';
            $params['users'] = array_values($ids);
            $types['users'] = ArrayParameterType::BINARY;
        }
        if (null !== $tags && null !== ($itemIds = $this->itemIds($tags))) {
            if ([] === $itemIds) {
                return $this->response([], null, [0, 0, 0, 0], $this->unfilteredEntries($byGroup), $byGroup);
            }
            $where[] = 'timber_item_id IN (:items)';
            $params['items'] = $itemIds;
            $types['items'] = ArrayParameterType::BINARY;
        }
        $cursor = null;
        if (null !== $before) {
            if (!preg_match('/^(\d{1,20})_([0-9a-f]{32})$/', $before, $match)) {
                throw new \InvalidArgumentException('before is not a cursor of this API.');
            }
            $cursor = [(int) $match[1], hex2bin($match[2])];
        }

        [$groups, $events, $photos, $people] = $this->read($where, $params, $types, $byGroup);
        $totals = [\count($groups), $events, $photos, $people];
        // Without a filter the entries are the same ones: no second reading.
        $unfiltered = ['1 = 1'] === $where ? $totals[0] : $this->unfilteredEntries($byGroup);

        usort($groups, static fn (array $a, array $b) => $b['first'] <=> $a['first'] ?: strcmp($b['id'], $a['id']));
        if ($cursor) {
            $groups = array_values(array_filter($groups, static fn (array $g) => $g['first'] < $cursor[0] || ($g['first'] === $cursor[0] && strcmp($g['id'], $cursor[1]) < 0)));
        }
        $page = \array_slice($groups, 0, self::PAGE_SIZE);
        $last = end($page);
        $next = \count($groups) > self::PAGE_SIZE ? $last['first'].'_'.bin2hex($last['id']) : null;

        return $this->response($page, $next, $totals, $unfiltered, $byGroup);
    }

    /**
     * Reads the events matching the filter and groups them into entries (see MAX_GAP_MICROSECONDS).
     *
     * @param list<string>        $where
     * @param array<string,mixed> $params
     * @param array<string,mixed> $types
     *
     * @return array{0: list<array<string, mixed>>, 1: int, 2: int, 3: int} groups in arrival order, number of events, of photos, of people
     */
    private function read(array $where, array $params, array $types, bool $byGroup): array
    {
        // Who an event counts for: its user, or the user's group.
        $actor = $byGroup ? '(SELECT group_id FROM users WHERE users.id = timber_item_events.user_id)' : 'user_id';
        $connection = $this->em->getConnection();
        if ($byGroup && ($hidden = $this->hiddenFromVisitors())) {
            $where[] = 'id NOT IN (:hidden)';
            $params['hidden'] = $hidden;
            $types['hidden'] = ArrayParameterType::BINARY;
        }
        $photoIds = array_map(static fn (string $id) => Uuid::fromBinary($id)->toRfc4122(),
            $connection->fetchFirstColumn('SELECT id FROM attributes WHERE type = ?', [AttributeType::Photo->value]));
        $params['photoIds'] = $photoIds ?: ['-'];
        $types['photoIds'] = ArrayParameterType::STRING;
        $rows = $connection->fetchAllAssociative(
            'SELECT id, '.$actor.' AS actor, received_at,
                    (type = \'attribute_recorded\' AND JSON_VALUE(data, \'$.attribute_id\') IN (:photoIds)) AS photo
             FROM timber_item_events WHERE '.implode(' AND ', $where).' ORDER BY received_at, id',
            $params,
            $types,
        );

        $groups = [];
        $open = [];
        $photos = 0;
        $people = [];
        foreach ($rows as $row) {
            $at = self::microseconds($row['received_at']);
            $index = $open[$row['actor']] ?? null;
            if (null === $index || $at - $groups[$index]['last'] >= self::MAX_GAP_MICROSECONDS) {
                $open[$row['actor']] = $index = \count($groups);
                $groups[] = ['id' => $row['id'], 'user' => $row['actor'], 'first' => $at, 'firstAt' => $row['received_at'], 'ids' => []];
            }
            $groups[$index]['last'] = $at;
            $groups[$index]['ids'][] = $row['id'];
            $photos += (int) $row['photo'];
            $people[$row['actor']] = true;
        }

        return [$groups, \count($rows), $photos, \count($people)];
    }

    /**
     * Recordings of the sponsor name, their voids and the restores of those voids. Left out before the events are grouped,
     * so that entries, totals and pages are those of what remains.
     *
     * @return list<string> event ids (binary)
     */
    private function hiddenFromVisitors(): array
    {
        $attribute = $this->em->getRepository(Attribute::class)->findOneBy(['key' => self::SPONSOR_NAME_KEY]);
        if (!$attribute) {
            return [];
        }
        $connection = $this->em->getConnection();
        $level = $connection->fetchFirstColumn('SELECT id FROM timber_item_events WHERE type = ? AND JSON_VALUE(data, \'$.attribute_id\') = ?', ['attribute_recorded', $attribute->id->toRfc4122()]);
        $all = $level;
        while ($level) {
            $level = $connection->fetchFirstColumn('SELECT id FROM timber_item_events WHERE reference_id IN (?)', [$level], [ArrayParameterType::BINARY]);
            array_push($all, ...$level);
        }

        return $all;
    }

    /** The number of entries over all events, formed like the ones of `totals`. */
    private function unfilteredEntries(bool $byGroup): int
    {
        return \count($this->read(['1 = 1'], [], [], $byGroup)[0]);
    }

    /**
     * @return list<string>|null the ids (binary) of what the tags name; null for "all"
     */
    private function itemIds(string $tags): ?array
    {
        // A beam tag is read here; numbers and ranges are left to the rule of the console commands, so that it exists once.
        $beams = [];
        $numbers = [];
        foreach (explode(',', $tags) as $part) {
            if (preg_match('/^\s*0*(\d+)\s*-?\s*([A-Za-z])\s*$/', $part, $m) && (int) $m[1] >= 1 && (int) $m[1] <= StemSelection::MAX_TAG_NUMBER) {
                $beams[] = ((int) $m[1]).'-'.strtoupper($m[2]);
            } else {
                $numbers[] = $part;
            }
        }
        $stems = [] === $numbers ? [] : $this->selection->parseRange(implode(',', $numbers));
        // "all" stands alone: null from parseRange next to beam tags is as unreadable as a part that is not a range
        if (false === $stems || (null === $stems && [] !== $beams)) {
            throw new \InvalidArgumentException(\sprintf('"%s" is not a tag filter. Use all, 104, 100-120, 104-A or several parts separated by commas (numbers 1 to %d).', $tags, StemSelection::MAX_TAG_NUMBER));
        }
        if (null === $stems) {
            return null;
        }
        // Voided stems and beams are included on purpose: their events are part of the history.
        $connection = $this->em->getConnection();
        $level = [] === $stems ? [] : $connection->fetchFirstColumn('SELECT id FROM timber_items WHERE parent_id IS NULL AND tag_number IN (?)', [array_map('strval', $stems)], [ArrayParameterType::STRING]);
        $all = $level;
        while ($level) {
            $level = $connection->fetchFirstColumn('SELECT id FROM timber_items WHERE parent_id IN (?)', [$level], [ArrayParameterType::BINARY]);
            array_push($all, ...$level);
        }
        if ($beams) {
            array_push($all, ...$connection->fetchFirstColumn('SELECT id FROM timber_items WHERE parent_id IS NOT NULL AND tag_number IN (?)', [array_values(array_unique($beams))], [ArrayParameterType::STRING]));
        }

        return array_values(array_unique($all));
    }

    /**
     * @param list<array<string, mixed>> $page       groups of the requested page, newest first
     * @param int[]                      $totals     entries, events, photos, people
     * @param int                        $unfiltered entries without any filter
     *
     * @return array<string, mixed>
     */
    private function response(array $page, ?string $next, array $totals, int $unfiltered, bool $byGroup): array
    {
        $names = [];
        // A group whose only events are hidden is not offered as a filter.
        $hidden = $byGroup ? $this->hiddenFromVisitors() : [];
        $query = $byGroup
            ? 'SELECT id, name FROM user_groups WHERE id IN (SELECT u.group_id FROM users u JOIN timber_item_events e ON e.user_id = u.id'.($hidden ? ' WHERE e.id NOT IN (?)' : '').') ORDER BY name'
            : 'SELECT id, name FROM users WHERE id IN (SELECT DISTINCT user_id FROM timber_item_events) ORDER BY name';
        foreach ($this->em->getConnection()->fetchAllAssociative($query, $hidden ? [$hidden] : [], $hidden ? [ArrayParameterType::BINARY] : []) as $actor) {
            $names[$actor['id']] = $actor['name'];
        }
        $people = array_map(static fn (string $id) => ['id' => Uuid::fromBinary($id)->toRfc4122(), 'name' => $names[$id]], array_keys($names));

        return [
            'entries' => $page ? $this->entries($page, $names) : [],
            'next_cursor' => $next,
            'entries_unfiltered' => $unfiltered,
            'totals' => ['entries' => $totals[0], 'events' => $totals[1], 'photos' => $totals[2], 'users' => $totals[3]],
            'users' => $people,
        ];
    }

    /**
     * @param list<array<string, mixed>> $page
     * @param array<string,string>       $names user name by binary id
     *
     * @return list<array<string, mixed>>
     */
    private function entries(array $page, array $names): array
    {
        $ids = array_merge(...array_column($page, 'ids'));
        $events = $this->loadEvents($ids);
        // A voided or restored event names what it affects; a restore points to a void, which points to the original.
        for ($depth = 0; $depth < 2; ++$depth) {
            $missing = array_unique(array_filter(array_diff(array_column($events, 'reference_id'), array_keys($events))));
            if (!$missing) {
                break;
            }
            $events += $this->loadEvents($missing);
        }

        $itemIds = array_values(array_unique(array_column(array_intersect_key($events, array_flip($ids)), 'timber_item_id')));
        $items = [];
        foreach ($this->em->getConnection()->fetchAllAssociative('SELECT id, tag_number, parent_id FROM timber_items WHERE id IN (?)', [$itemIds], [ArrayParameterType::BINARY]) as $item) {
            $items[$item['id']] = $item;
        }
        $attributes = [];
        foreach ($this->em->getRepository(Attribute::class)->findAll() as $attribute) {
            $attributes[$attribute->id->toRfc4122()] = $attribute;
        }
        $labels = [];
        foreach ($this->em->getRepository(AttributeOption::class)->findAll() as $option) {
            $labels[$option->id->toRfc4122()] = $option->label;
        }

        $entries = [];
        foreach ($page as $group) {
            $changes = [];
            $order = [];
            $recorded = [];
            foreach ($group['ids'] as $id) {
                $event = $events[$id];
                $order[$event['timber_item_id']] ??= \count($order);
                $changes[$event['timber_item_id']][] = [...$this->change($event, $events, $attributes, $labels), 'recorded_at' => Timestamp::format(self::date($event['recorded_at']))];
                $recorded[] = $event['recorded_at'];
            }
            // Stem before its beams; otherwise in the order the events came in.
            $rank = static function (string $itemId) use ($order, $items): array {
                $parent = $items[$itemId]['parent_id'] ?? null;

                return [isset($order[$parent]) ? $order[$parent] : $order[$itemId], null === $parent ? 0 : 1, $order[$itemId]];
            };
            $itemIdsOfEntry = array_keys($order);
            usort($itemIdsOfEntry, static fn (string $a, string $b) => $rank($a) <=> $rank($b));

            sort($recorded);
            $entries[] = [
                'id' => Uuid::fromBinary($group['id'])->toRfc4122(),
                'received_at' => Timestamp::format(self::date($group['firstAt'])),
                'user' => ['id' => Uuid::fromBinary($group['user'])->toRfc4122(), 'name' => $names[$group['user']] ?? ''],
                'recorded_from' => Timestamp::format(self::date($recorded[0])),
                'recorded_to' => Timestamp::format(self::date(end($recorded))),
                'event_count' => \count($group['ids']),
                'items' => array_map(static fn (string $itemId) => [
                    'timber_item_id' => Uuid::fromBinary($itemId)->toRfc4122(),
                    'label' => $items[$itemId]['tag_number'] ?? 'ohne Kennung',
                    'changes' => $changes[$itemId],
                ], $itemIdsOfEntry),
            ];
        }

        return $entries;
    }

    /**
     * @param array<string, mixed>                $event
     * @param array<string, array<string, mixed>> $events     by binary id
     * @param array<string, Attribute>            $attributes by id (RFC 4122)
     * @param array<string, string>               $labels     option label by id
     *
     * @return array{kind: string, name: string, value: string} see ActivityChange in frontend/admin/src/api/contract.ts
     */
    private function change(array $event, array $events, array $attributes, array $labels): array
    {
        $data = json_decode($event['data'], true);

        switch ($event['type']) {
            case 'created':
                return ['kind' => 'created', 'name' => null === $data['parent_id'] ? 'Stamm' : 'Balken', 'value' => 'angelegt'];
            case 'tag_assigned':
                return ['kind' => 'tag', 'name' => 'Kennung', 'value' => (string) $data['tag_number']];
            case 'attribute_recorded':
                $attribute = $attributes[$data['attribute_id']];
                if (AttributeType::Photo === $attribute->type) {
                    return ['kind' => 'photo', 'name' => $attribute->name, 'value' => 'hinzugefügt'];
                }
                $value = ValueText::forDisplay($attribute, $data['value'], $labels);

                return ['kind' => 'value', 'name' => $attribute->name, 'value' => $value];
        }

        // voided or restored: the words are those of what it affects
        $verb = 'voided' === $event['type'] ? 'storniert' : 'wiederhergestellt';
        $target = $this->affected($event, $events);
        $what = $target ? $this->change($target, $events, $attributes, $labels) : null;
        // Only the assignment of one photo is voided (app:photo:move, deleting a photo), not all photos.
        if ('voided' === $event['type'] && 'photo' === ($what['kind'] ?? null)) {
            return ['kind' => 'photo_removed', 'name' => $what['name'], 'value' => 'entfernt'];
        }

        return [
            'kind' => $event['type'],
            'name' => $what['name'] ?? 'Ereignis',
            'value' => $verb,
        ];
    }

    /**
     * The event a voided or restored event refers to; null if it cannot be found.
     *
     * @param array<string, mixed>                $event
     * @param array<string, array<string, mixed>> $events by binary id
     *
     * @return array<string, mixed>|null
     */
    private function affected(array $event, array $events): ?array
    {
        $target = $events[$event['reference_id']] ?? null;
        // A restore refers to the void it lifts; what matters is what that void had voided.
        if ('voided' === ($target['type'] ?? null) && 'restored' === $event['type']) {
            $target = $events[$target['reference_id']] ?? null;
        }

        return $target;
    }

    /**
     * @param list<string> $ids binary
     *
     * @return array<string, array<string, mixed>> by binary id
     */
    private function loadEvents(array $ids): array
    {
        $events = [];
        foreach ($this->em->getConnection()->fetchAllAssociative('SELECT id, timber_item_id, type, data, recorded_at, reference_id FROM timber_item_events WHERE id IN (?)', [$ids], [ArrayParameterType::BINARY]) as $row) {
            $events[$row['id']] = $row;
        }

        return $events;
    }

    private static function date(string $databaseValue): \DateTimeImmutable
    {
        return \DateTimeImmutable::createFromFormat(self::DB_FORMAT, $databaseValue, new \DateTimeZone('UTC'));
    }

    private static function microseconds(string $databaseValue): int
    {
        return strtotime(substr($databaseValue, 0, 19).' UTC') * 1_000_000 + (int) substr($databaseValue, 20, 6);
    }
}
