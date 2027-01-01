<?php

namespace App\Snapshot;

use App\Api\Timestamp;
use App\Entity\Attribute;
use App\Entity\AttributeOption;
use App\Entity\AttributeType;
use App\Entity\TimberItem;
use App\Entity\TimberItemState;
use App\Entity\User;
use App\Entity\UserGroup;
use App\Photo\PhotoTakenAt;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\Uid\Uuid;

/** Snapshot in frontend/shared/contract.ts: the current state of everything that is not voided. */
final class SnapshotBuilder
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly LoggerInterface $logger,
        private readonly PhotoTakenAt $photoTimes,
    ) {
    }

    /**
     * @param list<string> $hiddenAttributeIds
     * @param bool         $byGroup            the visitor view: groups stand in for users, in `users`, `created_by` and every `user_id`
     *
     * @return array<string, mixed>
     */
    public function build(array $hiddenAttributeIds, bool $byGroup): array
    {
        $options = [];
        foreach ($this->em->getRepository(AttributeOption::class)->findBy([], ['sortOrder' => 'ASC']) as $option) {
            $options[$option->attribute->id->toRfc4122()][] = [
                'id' => $option->id->toRfc4122(),
                'label' => $option->label,
                'sort_order' => $option->sortOrder,
                'active' => $option->active,
            ];
        }

        // The capture time of an uploaded photo goes with its value (a photo not uploaded yet has none).
        $photoAttributes = array_flip(array_map(
            static fn (Attribute $attribute) => $attribute->id->toRfc4122(),
            $this->em->getRepository(Attribute::class)->findBy(['type' => AttributeType::Photo]),
        ));
        $takenAt = $this->photoTimes->byPhotoId();

        $users = $this->em->getRepository(User::class)->findBy([], ['name' => 'ASC']);
        // The id that stands for a user in the answer: the own one, or the group's.
        $shownAs = [];
        foreach ($users as $user) {
            $shownAs[$user->id->toRfc4122()] = ($byGroup ? $user->group : $user)->id->toRfc4122();
        }
        $listed = $byGroup
            ? array_values(array_filter(
                $this->em->getRepository(UserGroup::class)->findBy([], ['name' => 'ASC']),
                static fn (UserGroup $group) => \in_array($group->id->toRfc4122(), $shownAs, true),
            ))
            : $users;

        $values = [];
        foreach ($this->em->getRepository(TimberItemState::class)->findAll() as $state) {
            $attributeId = $state->attributeId->toRfc4122();
            $records = $state->valueRecords;
            if (isset($photoAttributes[$attributeId])) {
                $records = array_map(static fn (array $record) => isset($takenAt[$record['value']]) ? $record + ['taken_at' => $takenAt[$record['value']]] : $record, $records);
            }
            $records = array_map(static fn (array $record) => array_replace($record, ['user_id' => $shownAs[$record['user_id']]]), $records);
            $values[$state->timberItemId->toRfc4122()][$attributeId] = $records;
        }

        // Each item's own event with the latest device time, voided ones included; of equal times the one received last.
        $changed = [];
        foreach ($this->em->getConnection()->fetchAllAssociative('SELECT timber_item_id, recorded_at, user_id FROM (
                SELECT timber_item_id, recorded_at, user_id,
                    ROW_NUMBER() OVER (PARTITION BY timber_item_id ORDER BY recorded_at DESC, received_at DESC, id DESC) AS position
                FROM timber_item_events) AS events WHERE position = 1') as $row) {
            $changed[Uuid::fromBinary($row['timber_item_id'])->toRfc4122()] = [
                'at' => Timestamp::format(new \DateTimeImmutable($row['recorded_at'], new \DateTimeZone('UTC'))),
                'user_id' => $shownAs[Uuid::fromBinary($row['user_id'])->toRfc4122()],
            ];
        }

        $items = [];
        foreach ($this->em->getRepository(TimberItem::class)->findBy([], ['createdAt' => 'ASC']) as $item) {
            if (!$item->voidedAt) {
                $items[] = $item;
            }
        }

        $this->logger->info(\sprintf('Snapshot delivered: %d timber items', \count($items)), ['timber_items' => \count($items)]);

        return [
            'schema_version' => 1,
            'generated_at' => Timestamp::format(new \DateTimeImmutable()),
            'users' => array_map(static fn (User|UserGroup $entry) => [
                'id' => $entry->id->toRfc4122(),
                'name' => $entry->name,
            ], $listed),
            'attributes' => array_map(static fn (Attribute $attribute) => [
                'id' => $attribute->id->toRfc4122(),
                'key' => $attribute->key,
                'name' => $attribute->name,
                'description' => $attribute->description,
                'type' => $attribute->type->value,
                'unit' => $attribute->unit,
                'is_series' => $attribute->isSeries,
                'is_multiline' => $attribute->isMultiline,
                'is_inheritable' => $attribute->isInheritable,
                'applies_to' => $attribute->appliesTo,
                'hidden_when' => $attribute->hiddenWhen,
                'sort_order' => $attribute->sortOrder,
                'active' => $attribute->active,
                'options' => $options[$attribute->id->toRfc4122()] ?? [],
            ], $this->em->getRepository(Attribute::class)->findBy([], ['sortOrder' => 'ASC'])),
            'hidden_attribute_ids' => $hiddenAttributeIds,
            'timber_items' => array_map(static fn (TimberItem $item) => [
                'id' => $item->id->toRfc4122(),
                'parent_id' => $item->parentId?->toRfc4122(),
                'tag_number' => $item->tagNumber,
                'has_children' => $item->hasChildren,
                'created_at' => Timestamp::format($item->createdAt),
                'created_by' => $shownAs[$item->createdBy->toRfc4122()],
                'changed' => $changed[$item->id->toRfc4122()],
                // An object, also when empty: a PHP array without keys would become [].
                'values' => (object) ($values[$item->id->toRfc4122()] ?? []),
            ], $items),
        ];
    }
}
