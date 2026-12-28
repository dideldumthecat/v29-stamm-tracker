<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import {
  ChevronRightIcon,
  CircleCheckIcon,
  ClockExclamationPointIcon,
  PauseIcon,
  RefreshCwIcon,
  TriangleAlertIcon,
  Trash2Icon,
  XIcon,
} from '@lucide/vue'
import { ApiError } from '@/api/client'
import type { Event } from '@v29/shared/contract'
import { useInviteDraftStore } from '@/stores/inviteDraft'
import { useTimberItemStore, type StoredPhoto, type SyncResult } from '@/stores/timberItems'
import { checkForUpdateNow } from '@/composables/useUpdateCheck'
import { formatValueLine } from '@/utils/attributeDraft'
import { formatAgo, formatRecent, useNow } from '@v29/shared/time'
import { formatBytes } from '@/utils/photo'
import { plural } from '@/utils/plural'
import { useSyncReminder } from '@/composables/useSyncReminder'
import { reminderText } from '@/utils/syncReminder'
import { useToast } from '@/composables/useToast'
import ConfirmSheet from '@/components/ConfirmSheet.vue'
import FormattedTag from '@v29/shared/FormattedTag.vue'
import RejectedAlerts from '@/components/RejectedAlerts.vue'
import SignInForm from '@/components/SignInForm.vue'

const router = useRouter()
const store = useTimberItemStore()
const now = useNow()
const overdue = useSyncReminder()
const overdueText = computed(() =>
  overdue.value === null
    ? null
    : reminderText(store.pendingCount - store.photos.length, store.photos.length, overdue.value),
)

// Set after a successful sync: the page stays on the result until the user leaves.
// A sync right after sign-in elsewhere hands its result over when it rejected something.
const result = ref((router.options.history.state.syncResult as SyncResult | undefined) ?? null)
const transferred = computed(() => result.value?.transferred ?? null)
const uploadedPhotos = computed(() => result.value?.photos?.uploaded ?? 0)
// "3 Einträge übertragen, 2 Fotos hochgeladen" – whichever parts there are.
const transferredText = computed(() =>
  [
    transferred.value ? `${plural(transferred.value, 'Eintrag', 'Einträge')} übertragen` : null,
    uploadedPhotos.value ? `${plural(uploadedPhotos.value, 'Foto', 'Fotos')} hochgeladen` : null,
  ]
    .filter((part) => part !== null)
    .join(', '),
)
const failure = ref<ApiError | null>(null)
// A code typed before leaving for the privacy policy: the sign-in form is there again on return.
const isSignInResumed = ref(useInviteDraftStore().input !== '')

function itemInfo(itemId: string) {
  // A removed beam is gone from the items, but its rows must still name it.
  const removed = store.removedBeams.get(itemId)
  const item = removed ?? store.items.find((candidate) => candidate.id === itemId)
  return {
    itemId,
    parentId: item?.parent_id ?? null,
    tagNumber: item?.tag_number ?? null,
    isRemoved: removed !== undefined,
    kind: item?.parent_id ? 'Balken' : 'Stamm',
  }
}

type Group = ReturnType<typeof itemInfo>

// One section per item, the most recently changed on top; entries within a section in recording order.
// Exception: "created" and "voided" of a beam are rows of its stem's section, so a beam only gets
// a section of its own for values and photos. The tag of a new item belongs to "angelegt" and gets no row.
// Photos whose event is already on the server (only the file is left) have no event: they get a row of their own.
const sections = computed(() => {
  const byItem = new Map<
    string,
    Group & {
      isNew: boolean
      rows: { event: Event; group: Group }[]
      photos: StoredPhoto[]
    }
  >()
  const of = (itemId: string) => {
    if (!byItem.has(itemId)) {
      byItem.set(itemId, { ...itemInfo(itemId), isNew: false, rows: [], photos: [] })
    }
    return byItem.get(itemId)!
  }
  for (const event of store.events) {
    if (!store.isEntry(event)) {
      continue
    }
    const group = itemInfo(event.timber_item_id)
    const isBeamRow = group.parentId && event.type !== 'attribute_recorded'
    const section = of(isBeamRow ? group.parentId! : group.itemId)
    section.isNew ||= event.type === 'created' && !group.parentId
    section.rows.push({ event, group })
  }
  for (const photo of store.photos) {
    if (!store.isPhotoQueued(photo.id)) {
      of(photo.timber_item_id).photos.push(photo)
    }
  }
  // Display only. Reversing first lets sections with the same latest time keep the reverse queue order.
  const latest = (section: { rows: { event: Event }[]; photos: StoredPhoto[] }) =>
    Math.max(
      ...section.rows.map(({ event }) => Date.parse(event.recorded_at)),
      ...section.photos.map((photo) => Date.parse(photo.taken_at)),
    )
  return [...byItem.values()].reverse().sort((a, b) => latest(b) - latest(a))
})

const photoBytes = computed(() => store.photos.reduce((sum, photo) => sum + photo.size, 0))
const photoOf = (event: Event) =>
  event.type === 'attribute_recorded'
    ? store.photos.find((photo) => photo.id === event.data.value)
    : undefined

const progressText = computed(() => {
  const current = store.progress
  return current?.phase === 'photos'
    ? `Foto ${Math.min(current.done + 1, current.total)} von ${current.total}`
    : 'Daten werden übertragen …'
})
const progressPercent = computed(() =>
  store.progress?.phase === 'photos' ? (store.progress.done / store.progress.total) * 100 : 0,
)

const photoLabel = (photo: StoredPhoto) => `Foto (${formatBytes(photo.size)})`

// The result page stands for "everything is on the server"; photos still waiting keep the list.
const isDone = computed(
  () => store.pendingCount === 0 || (result.value !== null && store.photos.length === 0),
)

function describe(event: Event, kind: string): string {
  // Entries are "created" or "attribute_recorded"; a tag belongs to its "created".
  if (event.type !== 'attribute_recorded') {
    return `${kind} angelegt`
  }
  const attribute = store.attributes.find((candidate) => candidate.id === event.data.attribute_id)
  if (!attribute) {
    return 'Unbekanntes Merkmal'
  }
  if (attribute.type === 'photo') {
    const photo = photoOf(event)
    return photo ? photoLabel(photo) : 'Foto'
  }
  return formatValueLine(attribute, event.data.value)
}

const toDiscard = ref<{ event: Event; group: Group } | null>(null)
// A new stem takes its new beams along; a beam has none.
const discardedBeamCount = computed(() =>
  toDiscard.value?.event.type === 'created' && toDiscard.value.group.kind === 'Stamm'
    ? store.childrenOf(toDiscard.value.group.itemId).length
    : 0,
)

// Tag of the new beam that blocks discarding a removal; null if the removal can be discarded.
const blockedTag = computed(() =>
  toDiscard.value ? store.tagTakenOver(toDiscard.value.event) : null,
)

function onDiscard() {
  store.discardEntry(toDiscard.value!.event.id)
  toDiscard.value = null
}

const failureText = computed(() => {
  const error = failure.value
  if (!error) {
    return null
  }
  const count = store.pendingCount
  const kept = `Deine ${plural(count, 'Eintrag bleibt', 'Einträge bleiben')} auf diesem Gerät.`
  switch (error.status) {
    case 0:
      return `Keine Verbindung zum Server. ${kept} Versuch es erneut, sobald du Empfang hast.`
    case 401:
      return `Kein Zugang: Dieses Gerät ist nicht (mehr) angemeldet. ${kept} Melde dich mit deinem Einladungscode neu an.`
    case 400:
      // The server rejects the whole batch; retrying sends the same batch again.
      return `Der Server hat die Übertragung abgelehnt (${error.message}). ${kept} Erneutes Versuchen hilft nicht – bitte melde das der Administration.`
    default:
      return `Fehler auf dem Server (${error.status}). ${kept} Versuch es später erneut.`
  }
})

const PHOTO_ERRORS: Record<number, string> = {
  0: 'Keine Verbindung zum Server',
  413: 'Datei zu groß',
  415: 'Datei ist kein JPEG',
}

function photoNotice({ photos, cancelled }: SyncResult): string | null {
  const open = store.photos.length
  const left = `${plural(open, 'Foto bleibt', 'Fotos bleiben')} auf diesem Gerät.`
  if (cancelled === 'photos') {
    return `Angehalten. ${left}`
  }
  if (!photos?.failed) {
    return null
  }
  const reason = PHOTO_ERRORS[photos.errorStatus ?? -1] ?? `Fehler ${photos.errorStatus}`
  return `${photos.failed} von ${photos.uploaded + photos.failed} Fotos konnten nicht hochgeladen werden (${reason}). ${left}`
}

async function onSync() {
  isSignInResumed.value = false
  failure.value = null
  // The "Angehalten" toast of the previous run no longer applies.
  useToast().hide()
  try {
    const synced = await store.sync()
    if (synced.cancelled === 'data') {
      const count = store.pendingCount
      useToast().show({
        before: `Angehalten. Deine ${plural(count, 'Eintrag bleibt', 'Einträge bleiben')} auf diesem Gerät.`,
        kind: 'warning',
      })
      return
    }
    result.value = synced
    const notice = photoNotice(synced)
    if (notice) {
      // Stopped by the user = warning; photos that failed to upload = error.
      useToast().show({ before: notice, kind: synced.cancelled === 'photos' ? 'warning' : 'error' })
    }
    // Reception is proven now. Not awaited: the result page must not wait for it.
    void checkForUpdateNow()
  } catch (error) {
    if (!(error instanceof ApiError)) {
      throw error
    }
    failure.value = error
  }
}

// One button for both: while syncing, a tap stops the sync.
function onMainButton() {
  return store.isSyncing ? store.stopSync() : onSync()
}
</script>

<template>
  <div class="flex min-h-0 flex-col overflow-y-auto">
    <header class="flex h-header shrink-0 items-center gap-3 border-b-2 border-ink px-gutter">
      <button
        type="button"
        class="flex size-11 items-center justify-center rounded-lg border-2 border-current"
        aria-label="Schließen"
        @click="router.push({ name: 'start' })"
      >
        <XIcon :size="22" aria-hidden="true" />
      </button>
      <h1 class="flex-1 text-center text-xl font-bold">
        Synchronisierung<template v-if="store.pendingCount > 0">
          ({{ store.pendingCount }})</template
        >
      </h1>
      <span class="w-11 shrink-0"></span>
    </header>
    <p class="border-b border-line py-2 px-gutter text-center text-caption text-mute">
      Stand der Daten:
      {{ store.lastSyncedAt ? formatAgo(store.lastSyncedAt, now) : 'noch nie' }}
    </p>

    <div
      v-if="isDone"
      class="flex flex-auto flex-col items-center justify-center gap-4 py-8 px-gutter text-center"
      role="status"
    >
      <CircleCheckIcon :size="64" :stroke-width="1.5" aria-hidden="true" />
      <h2 class="text-display font-bold text-balance">
        {{ transferred !== null ? 'Synchronisiert' : 'Keine Änderungen auf diesem Gerät' }}
      </h2>
      <p class="max-w-[32ch] leading-message text-mute">
        <template v-if="transferredText">{{ transferredText }}, aktueller Stand geladen.</template>
        <template v-else-if="transferred === 0">Aktueller Stand geladen.</template>
        <template v-else>Daten aktualisieren lädt den neuesten Stand vom Server.</template>
      </p>
      <RejectedAlerts :rejected="result?.rejected ?? []" />
    </div>

    <div v-else class="flex flex-col gap-5 py-4 px-gutter">
      <div
        v-if="overdueText"
        class="flex flex-col gap-1 rounded-lg border-2 border-alert bg-paper px-3.5 py-3 text-sm leading-copy"
        role="status"
      >
        <strong class="flex items-center gap-2 text-base text-alert"
          ><ClockExclamationPointIcon :size="20" class="shrink-0" aria-hidden="true" />Länger nicht
          synchronisiert</strong
        >
        <span>{{ overdueText }}</span>
      </div>
      <RejectedAlerts :rejected="result?.rejected ?? []" />
      <section v-for="section in sections" :key="section.itemId">
        <!-- A removed beam has no screen to link to: its heading stands alone. -->
        <component
          :is="section.isRemoved ? 'div' : RouterLink"
          v-if="section.tagNumber"
          v-bind="
            section.isRemoved
              ? {}
              : { to: { name: 'timber-item', params: { tagNumber: section.tagNumber } } }
          "
          class="flex min-h-11 w-full items-center justify-between border-b-2 border-ink text-left"
        >
          <strong class="flex items-center gap-2 text-lg tabular-nums">
            <span
              >{{ section.kind }}
              <FormattedTag
                :tag-number="section.tagNumber"
                :class="section.isRemoved ? '' : 'underline underline-offset-4'"
            /></span>
            <span
              v-if="section.isNew"
              class="rounded-xl border-[1.5px] border-current px-2 py-[3px] text-xs font-semibold whitespace-nowrap"
              >neu</span
            >
          </strong>
          <ChevronRightIcon
            v-if="!section.isRemoved"
            :size="24"
            class="shrink-0"
            aria-hidden="true"
          />
        </component>
        <div
          v-for="{ event, group } in section.rows"
          :key="event.id"
          class="flex items-center gap-2 border-b border-line"
        >
          <div class="flex min-h-14 min-w-0 flex-1 flex-col justify-center py-1.5">
            <b v-if="event.type === 'voided'" class="font-semibold wrap-anywhere"
              >{{ group.kind }} <FormattedTag :tag-number="group.tagNumber!" /> entfernen</b
            >
            <b
              v-else-if="event.type === 'created' && group.parentId"
              class="font-semibold wrap-anywhere"
              >Balken angelegt: <FormattedTag :tag-number="group.tagNumber!"
            /></b>
            <b v-else class="font-semibold wrap-anywhere">{{ describe(event, group.kind) }}</b>
            <span class="mt-meta text-caption text-mute">{{
              formatRecent(event.recorded_at)
            }}</span>
          </div>
          <button
            type="button"
            class="flex size-11 shrink-0 items-center justify-center rounded-md border-2 border-ink bg-paper text-ink disabled:border-lockline disabled:text-mute"
            aria-label="Eintrag verwerfen"
            :disabled="store.isSyncing"
            @click="toDiscard = { event, group }"
          >
            <Trash2Icon :size="20" :stroke-width="2.5" aria-hidden="true" />
          </button>
        </div>
        <div
          v-for="photo in section.photos"
          :key="photo.id"
          class="flex min-h-14 flex-col justify-center border-b border-line py-1.5"
        >
          <b class="font-semibold">{{ photoLabel(photo) }}</b>
          <span class="mt-meta text-caption text-mute">{{ formatRecent(photo.taken_at) }}</span>
        </div>
      </section>
    </div>

    <div class="flex-auto"></div>

    <div
      class="sticky bottom-0 z-5 flex flex-col gap-2 border-t border-line bg-well pt-3 px-gutter pb-4"
    >
      <div
        v-if="failureText"
        class="flex flex-col gap-1 rounded-lg border-2 border-alert bg-paper px-3.5 py-3 text-sm leading-copy"
        role="alert"
      >
        <strong class="flex items-center gap-2 text-base text-alert"
          ><TriangleAlertIcon :size="20" class="shrink-0" aria-hidden="true" />Synchronisieren
          fehlgeschlagen</strong
        >
        <span>{{ failureText }}</span>
      </div>
      <SignInForm v-if="failure?.status === 401 || isSignInResumed" @signed-in="onSync" />
      <button
        v-else-if="transferred !== null && isDone"
        type="button"
        class="flex h-action w-full items-center justify-center gap-2.5 rounded-lg bg-ink text-lg font-bold text-paper short:h-16"
        @click="router.push({ name: 'start' })"
      >
        Zurück zum Start
      </button>
      <template v-else>
        <span
          v-if="store.photos.length > 0 && !store.isSyncing"
          class="text-center text-sm font-semibold"
          >{{ plural(store.photos.length, 'Foto', 'Fotos') }} · {{ formatBytes(photoBytes) }}</span
        >
        <div v-if="store.isSyncing" class="flex flex-col gap-1.5">
          <div
            class="relative h-2.5 overflow-hidden rounded-full bg-soft"
            role="progressbar"
            aria-label="Fortschritt der Synchronisierung"
            :aria-valuetext="progressText"
          >
            <div
              v-if="store.progress?.phase === 'photos'"
              class="h-full bg-ink transition-[width]"
              :style="{ width: `${progressPercent}%` }"
            ></div>
            <div
              v-else
              class="absolute inset-y-0 w-2/5 animate-indeterminate bg-ink motion-reduce:inset-x-0 motion-reduce:w-full motion-reduce:animate-none motion-reduce:opacity-40"
            ></div>
          </div>
          <span class="flex items-center justify-center gap-1.5 text-caption text-mute"
            ><RefreshCwIcon
              :size="14"
              class="animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />{{ progressText }}</span
          >
        </div>
        <button
          type="button"
          class="flex h-action w-full items-center justify-center gap-2.5 rounded-lg text-lg font-bold disabled:cursor-default disabled:bg-disabled disabled:text-mute short:h-16"
          :class="
            store.isSyncing
              ? 'border-2 border-ink bg-paper text-ink disabled:border-lockline'
              : 'bg-ink text-paper'
          "
          :disabled="store.isStopping"
          :aria-label="
            store.isSyncing && !store.isStopping ? 'Synchronisierung anhalten' : undefined
          "
          @click="onMainButton"
        >
          <PauseIcon v-if="store.isSyncing && !store.isStopping" :size="18" aria-hidden="true" />
          <RefreshCwIcon v-else-if="!store.isSyncing" :size="18" aria-hidden="true" />
          {{
            store.isStopping
              ? 'Wird angehalten …'
              : store.isSyncing
                ? 'Anhalten'
                : failure
                  ? 'Erneut versuchen'
                  : sections.length
                    ? 'Jetzt synchronisieren'
                    : 'Daten aktualisieren'
          }}
        </button>
        <span v-if="!store.isSyncing" class="text-center text-caption text-mute"
          >Braucht Empfang · lädt danach den aktuellen Stand</span
        >
      </template>
    </div>

    <ConfirmSheet
      v-if="toDiscard"
      :safe-label="blockedTag ? 'Verstanden' : 'Abbrechen'"
      :action-label="blockedTag ? undefined : 'Verwerfen'"
      emphasize-action
      @safe="toDiscard = null"
      @action="onDiscard"
    >
      <template #title>
        <template v-if="toDiscard.event.type === 'created'">
          {{ toDiscard.group.kind }} <FormattedTag :tag-number="toDiscard.group.tagNumber!" /> mit
          allen Angaben<template v-if="discardedBeamCount > 0">
            und {{ discardedBeamCount }} Balken</template
          >
          verwerfen?
        </template>
        <template v-else-if="toDiscard.event.type === 'voided'">
          Entfernen von {{ toDiscard.group.kind }}
          <FormattedTag :tag-number="toDiscard.group.tagNumber!" /> verwerfen?
        </template>
        <template v-else>Eintrag verwerfen?</template>
      </template>
      <p v-if="blockedTag">
        Der Buchstabe {{ blockedTag.slice(-1) }} ist inzwischen an einen neuen Balken vergeben. Um
        <FormattedTag :tag-number="blockedTag" /> zurückzuholen, erst den neuen Balken
        <FormattedTag :tag-number="blockedTag" /> entfernen.
      </p>
      <p v-else-if="toDiscard.event.type === 'voided'">
        Der Balken ist danach wieder da. Der Buchstabe
        {{ toDiscard.group.tagNumber!.slice(-1) }} ist dann wieder belegt.
      </p>
      <p v-else-if="toDiscard.event.type !== 'created'">
        {{ describe(toDiscard.event, toDiscard.group.kind) }}<br /><template
          v-if="photoOf(toDiscard.event)"
          >Das Foto wird vom Gerät gelöscht.<br /></template
        >Der bisherige Stand gilt wieder.
      </p>
      <p v-else>Nichts davon wird synchronisiert. Die Plakette ist danach wieder frei.</p>
    </ConfirmSheet>
  </div>
</template>
