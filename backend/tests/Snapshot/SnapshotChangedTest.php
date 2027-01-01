<?php

namespace App\Tests\Snapshot;

use App\Entity\EventType;
use App\Entity\TimberItemEvent;
use App\Entity\User;
use App\Entity\UserRole;
use App\Photo\PhotoMover;
use App\Snapshot\SnapshotBuilder;
use App\Tests\Photo\PhotoMoveTestCase;
use App\Tests\Support\Groups;
use Symfony\Component\Uid\Uuid;

/** `changed` of an item in the snapshot: its own event with the latest device time, voided ones included. */
class SnapshotChangedTest extends PhotoMoveTestCase
{
    private User $other;

    protected function setUp(): void
    {
        parent::setUp();
        $this->em->persist($this->other = new User('Ottilie', UserRole::Admin, Groups::v29($this->em), User::hashToken('b')));
        $this->em->flush();
    }

    public function testDeletingAPhotoCounts(): void
    {
        $item = $this->item('7');
        $photo = $this->photo($item);
        $before = new \DateTimeImmutable('-1 second');

        self::getContainer()->get(PhotoMover::class)->remove($photo, $this->other);

        $this->assertChanged($item, $this->other, $before);
    }

    public function testMovingAPhotoCountsForSourceAndTarget(): void
    {
        $source = $this->item('7');
        $target = $this->item('8');
        $photo = $this->photo($source);
        $before = new \DateTimeImmutable('-1 second');

        self::getContainer()->get(PhotoMover::class)->move([$photo], $this->target('8'), $this->other);

        $this->assertChanged($source, $this->other, $before);
        $this->assertChanged($target, $this->other, $before);
    }

    public function testVoidingOneValueCountsByDeviceTimeAndOnlyForTheItemItself(): void
    {
        $stem = $this->item('7');
        $beam = $this->item('7-A', $stem);
        $this->photo($stem);
        $recording = Uuid::fromBinary($this->em->getConnection()->fetchOne('SELECT id FROM timber_item_events WHERE type = ?', [EventType::AttributeRecorded->value]));
        $beamBefore = $this->changed($beam);

        $this->event($stem, EventType::Voided, '2099-01-01 12:00:00', $recording);
        // Received later, recorded earlier: the device time decides.
        $this->event($stem, EventType::Voided, '2000-01-01 12:00:00', $recording);

        self::assertSame(['at' => '2099-01-01T12:00:00.000Z', 'user_id' => $this->other->id->toRfc4122()], $this->changed($stem));
        self::assertSame($beamBefore, $this->changed($beam));

        $this->event($beam, EventType::Voided, '2099-02-01 12:00:00', $recording);
        self::assertSame('2099-01-01T12:00:00.000Z', $this->changed($stem)['at']);
    }

    public function testVisitorsGetTheGroupInPlaceOfTheUser(): void
    {
        $item = $this->item('7');

        self::assertSame($this->admin->group->id->toRfc4122(), $this->changed($item, byGroup: true)['user_id']);
    }

    private function event(Uuid $item, EventType $type, string $recordedAt, Uuid $reference): void
    {
        $this->em->persist(new TimberItemEvent(Uuid::v7(), $item, $type, [], new \DateTimeImmutable($recordedAt.' UTC'), $this->other, $reference));
        $this->em->flush();
    }

    /** @return array{at: string, user_id: string} */
    private function changed(Uuid $item, bool $byGroup = false): array
    {
        $items = array_column(self::getContainer()->get(SnapshotBuilder::class)->build([], $byGroup)['timber_items'], null, 'id');

        return $items[$item->toRfc4122()]['changed'];
    }

    private function assertChanged(Uuid $item, User $user, \DateTimeImmutable $notBefore): void
    {
        $changed = $this->changed($item);
        self::assertSame($user->id->toRfc4122(), $changed['user_id']);
        self::assertGreaterThan($notBefore, new \DateTimeImmutable($changed['at']));
    }
}
