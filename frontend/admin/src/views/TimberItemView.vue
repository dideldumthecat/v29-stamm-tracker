<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ChevronDownIcon, CornerLeftUpIcon, TreesIcon } from '@lucide/vue'
import { beamSummary } from '@v29/shared/attributes'
import type { Snapshot } from '@v29/shared/contract'
import type { ActivityEntry, ActivityResponse, KeyFigure, KeyFiguresResponse } from '@/api/contract'
import BeamRowLabel from '@v29/shared/BeamRowLabel.vue'
import FormattedTag from '@v29/shared/FormattedTag.vue'
import { formatRecent } from '@v29/shared/time'

import { formatDayMonth, formatDayMonthTime, formatTime, yearOf } from '@/activity'
import { ApiError, request } from '@/api/client'
import { TOO_MANY_REQUESTS } from '@/apiErrors'
import BackLink from '@/components/BackLink.vue'
import CardFailure from '@/components/CardFailure.vue'
import CardLoading from '@/components/CardLoading.vue'
import ItemPhotos from '@/components/ItemPhotos.vue'
import KeyFigures from '@/components/KeyFigures.vue'
import KeyValueRows from '@/components/KeyValueRows.vue'
import LoadFailure from '@/components/LoadFailure.vue'
import LoadingStatus from '@/components/LoadingStatus.vue'
import SponsorshipBadge from '@/components/SponsorshipBadge.vue'
import StatusCard from '@/components/StatusCard.vue'
import {
  beamsOf,
  historyPoints,
  normalizeTag,
  splitValues,
  stemNumber,
  timelineRows,
  itemRoute,
} from '@/detail'
import { isMarked, SPONSOR_NAME_KEY, SPONSORSHIP_KEY, valueOfKey } from '@/itemValues'

const route = useRoute()

const tag = computed(() => normalizeTag(String(route.params.tag)))

const status = ref<'loading' | 'ready' | 'missing' | 'error'>('loading')
const failure = ref(0)
const snapshot = ref<Snapshot | null>(null)
// Answers of an item the user has already left must not overwrite the current one.
let latest = 0

async function load() {
  const mine = ++latest
  status.value = 'loading'
  historyEntries.value = null
  keyFigures.value = null
  if (!tag.value) {
    status.value = 'missing'
    return
  }
  try {
    const response = await request<Snapshot>('GET', 'insights/snapshot')
    if (mine !== latest) return
    snapshot.value = response
    status.value = item.value ? 'ready' : 'missing'
  } catch (error) {
    if (mine !== latest) return
    failure.value = error instanceof ApiError ? error.status : 0
    status.value = 'error'
    return
  }
  if (status.value === 'ready') {
    void loadKeyFigures(mine)
    void loadHistory(mine)
  }
}

// Key figures and history are cards of their own: they load after the page and fail on their own.
const keyFigures = ref<KeyFigure[] | null>(null)
const keyFiguresFailure = ref<number | null>(null)
async function loadKeyFigures(mine = latest) {
  keyFiguresFailure.value = null
  keyFigures.value = null
  try {
    const response = await request<KeyFiguresResponse>(
      'GET',
      `insights/timber-items/${item.value!.id}/key-figures`,
    )
    if (mine === latest) keyFigures.value = response.figures
  } catch (error) {
    if (mine === latest) keyFiguresFailure.value = error instanceof ApiError ? error.status : 0
  }
}

const historyEntries = ref<ActivityEntry[] | null>(null)
const historyFailure = ref<number | null>(null)
async function loadHistory(mine = latest) {
  historyFailure.value = null
  historyEntries.value = null
  try {
    // The activity of a stem includes its beams; a beam is asked for with the number of its stem and filtered below.
    const entries: ActivityEntry[] = []
    let before: string | null = null
    do {
      const query = new URLSearchParams({ tags: stemNumber(tag.value!) })
      if (before) query.set('before', before)
      const response: ActivityResponse = await request('GET', `insights/activity?${query}`)
      entries.push(...response.entries)
      before = response.next_cursor
    } while (before)
    if (mine === latest) historyEntries.value = entries
  } catch (error) {
    if (mine === latest) historyFailure.value = error instanceof ApiError ? error.status : 0
  }
}

const items = computed(() => snapshot.value?.timber_items ?? [])
const item = computed(() => items.value.find((candidate) => candidate.tag_number === tag.value))
const isOwn = (pointItem: { timber_item_id: string }) => pointItem.timber_item_id === item.value?.id
const parent = computed(() =>
  items.value.find((candidate) => candidate.id === item.value?.parent_id),
)
const isBeam = computed(() => tag.value?.includes('-') ?? false)
const kind = computed(() => (isBeam.value ? 'Balken' : 'Stamm'))
const users = computed(() => snapshot.value?.users ?? [])
const attributes = computed(() => snapshot.value?.attributes ?? [])
const userName = (id: string) => users.value.find((user) => user.id === id)?.name ?? 'Unbekannt'

const parts = computed(() => splitValues(item.value!, parent.value, attributes.value, users.value))
/** The name on the sponsorship badge; null = no badge. Only stems can have a sponsor. */
const sponsor = computed(() =>
  !isBeam.value && isMarked(item.value!, attributes.value, SPONSORSHIP_KEY)
    ? String(valueOfKey(item.value!, attributes.value, SPONSOR_NAME_KEY) || 'Anonym')
    : null,
)
const beams = computed(() => (item.value && !isBeam.value ? beamsOf(item.value, items.value) : []))

const points = computed(() => {
  const own = new Set([item.value!.id, ...beams.value.map((beam) => beam.id)])
  return historyPoints(historyEntries.value ?? [], own, item.value!.id)
})

const timeline = computed(() => timelineRows(points.value, new Date().getFullYear()))
const hasYearMarks = computed(() => timeline.value.some((row) => row.year !== undefined))

const card = 'card p-4 sm:p-6'

// Last, so that everything `load` touches exists.
watch(() => route.params.tag, load, { immediate: true })
</script>

<template>
  <!-- Flex column, so the negative margins of the back link do not collapse with the margin of what follows. -->
  <main class="page-column flex flex-col pt-4 pb-(--page-bottom) [--page-bottom:2rem]">
    <!-- Without header (loading, error, not found) the link sits above the card. 44 px tap target, but only the text line (24 px)
         takes up space: the rest hangs into the padding and the gap below. With content it is the first element of the header. -->
    <BackLink v-if="status !== 'ready' || !item" class="-my-2.5 self-start" />

    <LoadFailure v-if="status === 'error'" :failure="failure" class="mt-2!" @retry="load" />

    <LoadingStatus v-else-if="status === 'loading'" role="status" class="mt-2!" />

    <StatusCard
      v-else-if="status === 'missing' || !item"
      title="Waldesruh"
      role="status"
      class="mt-2!"
    >
      <template #icon>
        <TreesIcon :size="96" :stroke-width="1.5" class="text-ink" aria-hidden="true" />
      </template>
      <template #text>{{ kind }} {{ tag ?? route.params.tag }} gibt es nicht (mehr).</template>
    </StatusCard>

    <template v-else>
      <!-- From 900 px on two columns (40/60): the photos stay in view (sticky, spanning both rows) while header and cards scroll on the right.
           Below, one column in the order of the DOM: Kopf, Fotos, Angelegt / Zuletzt geändert, Balken, Kennzahlen, Merkmale, Verlauf.
           Header and dates exist once, the grid only moves them. Their padding at the sides (below 900 px for the dates only) lines the text up with the cards.
           The last row takes the height the photos need beyond the text, so header and dates stay together. -->
      <div
        class="grid items-start gap-6 min-[900px]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] min-[900px]:grid-rows-[auto_auto_1fr]"
      >
        <header class="min-w-0 min-[900px]:col-start-2 min-[900px]:row-start-1 min-[900px]:pl-6">
          <BackLink class="mb-2 w-fit" />
          <!-- The badge sits beside the number, level with "STAMM"; where it does not fit, it wraps below, at the left. -->
          <div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
            <div>
              <p class="text-[22px] font-bold">{{ isBeam ? 'BALKEN' : 'STAMM' }}</p>
              <h1 class="-mr-(--tracking-tag) text-5xl font-extrabold tracking-tag tabular-nums">
                <FormattedTag :tag-number="tag!" />
              </h1>
              <RouterLink
                v-if="isBeam"
                :to="itemRoute(stemNumber(tag!))"
                class="mt-2 -mb-2.5 flex h-11 w-fit items-center gap-2 font-semibold"
              >
                <CornerLeftUpIcon :size="20" aria-hidden="true" />
                <span
                  >Aus Stamm
                  <FormattedTag :tag-number="stemNumber(tag!)" class="underline underline-offset-4"
                /></span>
              </RouterLink>
            </div>
            <SponsorshipBadge v-if="sponsor !== null" :key="item.id" :name="sponsor" />
          </div>
        </header>

        <!-- Sticky 24 px (like the gap between the cards) under the page header.
             `--photos-max` keeps the whole card in the viewport (the photo area shrinks, see ItemPhotos). It also leaves room for what sits below
             the grid at the end of the page (bottom padding of the page and the footer, measured as `--footer-height`): there the card ends with its grid area,
             and if it were taller it would be pushed up under the page header. -->
        <ItemPhotos
          :key="item.id"
          class="min-[900px]:sticky min-[900px]:top-[calc(var(--header-offset)+24px)] min-[900px]:col-start-1 min-[900px]:row-span-3 min-[900px]:row-start-1 min-[900px]:[--photos-max:calc(100dvh-var(--header-offset)-24px-var(--page-bottom)-var(--footer-height,0px))]"
          :photos="parts.photos"
          :tag="tag!"
          @deleted="load"
        />

        <div
          class="min-w-0 px-4 max-[900px]:border-x max-[900px]:border-transparent min-[900px]:col-start-2 min-[900px]:row-start-2 min-[900px]:mt-3 min-[900px]:-mb-2 sm:px-6"
        >
          <!-- Both blocks side by side at the left edge; when they do not fit, they stack. -->
          <dl class="flex flex-wrap gap-x-8 gap-y-3">
            <div>
              <dt class="text-caption wrap-anywhere text-mute">
                Angelegt von {{ userName(item.created_by) }}
              </dt>
              <dd class="text-label whitespace-nowrap text-ink tabular-nums">
                {{ formatRecent(item.created_at) }}
              </dd>
            </div>
            <div v-if="item.changed">
              <dt class="text-caption wrap-anywhere text-mute">
                Zuletzt geändert von {{ userName(item.changed.user_id) }}
              </dt>
              <dd class="text-label whitespace-nowrap text-ink tabular-nums">
                {{ formatRecent(item.changed.at) }}
              </dd>
            </div>
          </dl>
        </div>

        <div class="flex min-w-0 flex-col gap-6 min-[900px]:col-start-2 min-[900px]:row-start-3">
          <section v-if="beams.length" :class="card" aria-labelledby="beams-heading">
            <h2 id="beams-heading" class="text-lg font-bold">Balken</h2>
            <ul class="mt-2">
              <li v-for="beam in beams" :key="beam.id" class="border-line not-last:border-b">
                <RouterLink
                  :to="itemRoute(beam.tag_number)"
                  class="flex min-h-12 items-center gap-3 py-0.5"
                >
                  <BeamRowLabel
                    :tag-number="beam.tag_number"
                    :summary="beamSummary(beam, item, attributes)"
                  />
                </RouterLink>
              </li>
            </ul>
          </section>

          <CardFailure
            v-if="keyFiguresFailure !== null"
            :message="
              keyFiguresFailure === 429
                ? TOO_MANY_REQUESTS
                : 'Die Kennzahlen konnten nicht geladen werden.'
            "
            @retry="loadKeyFigures()"
          />
          <CardLoading v-else-if="keyFigures === null" heading="Kennzahlen" />
          <KeyFigures v-else :figures="keyFigures" />

          <section :class="card" aria-labelledby="values-heading">
            <h2 id="values-heading" class="text-lg font-bold">Merkmale</h2>
            <dl class="mt-2 divide-y divide-soft">
              <div
                v-for="row in parts.rows"
                :key="row.id"
                class="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-4 py-3 max-sm:grid-cols-[8.5rem_minmax(0,1fr)]"
              >
                <dt class="text-caption font-semibold wrap-anywhere text-mute">{{ row.name }}</dt>
                <dd class="space-y-3 wrap-anywhere">
                  <span
                    v-if="!row.lines.length"
                    role="img"
                    aria-label="nicht erfasst"
                    class="text-mute"
                    >–</span
                  >
                  <p v-for="(line, index) in row.lines" :key="index" class="leading-snug">
                    <span class="block whitespace-pre-line">{{ line.text }}</span>
                    <span v-if="line.source" class="mt-meta block text-caption text-mute">{{
                      line.source
                    }}</span>
                  </p>
                </dd>
              </div>
            </dl>
          </section>

          <CardFailure
            v-if="historyFailure !== null"
            :message="
              historyFailure === 429
                ? TOO_MANY_REQUESTS
                : 'Der Verlauf konnte nicht geladen werden.'
            "
            @retry="loadHistory()"
          />
          <CardLoading v-else-if="historyEntries === null" heading="Verlauf" />
          <details v-else class="group card">
            <summary
              class="flex cursor-pointer list-none items-center justify-between gap-3 p-4 text-lg font-bold sm:p-6 [&::-webkit-details-marker]:hidden"
            >
              Verlauf
              <ChevronDownIcon
                :size="22"
                class="shrink-0 group-open:rotate-180 motion-safe:transition-transform"
                aria-hidden="true"
              />
            </summary>
            <!-- Timeline by device time: date and time | line with a dot | person and what they changed. Year marks (only if not all points are in the current year) are rows without a dot. The line runs from the top mark (without marks: the first dot) to the last dot, behind the marks; at the top mark it starts hidden behind the pill. -->
            <ol class="px-4 pb-4 sm:px-6 sm:pb-6">
              <template v-for="(row, index) in timeline" :key="row.key">
                <!-- Hidden from screen readers: the year is read with each point's date instead, so the list stays a list of points. -->
                <li v-if="row.year !== undefined" aria-hidden="true" class="relative pb-5.5">
                  <!-- At the x position of the dots' line (56 px date column + 4 px); the pill is positioned, so it paints above the line. -->
                  <span
                    class="absolute -bottom-2.5 left-15 w-0.5 bg-soft"
                    :class="index === 0 ? 'top-3.25' : 'top-0'"
                  ></span>
                  <time
                    class="relative block h-6.5 w-18 rounded-full bg-ink text-center text-sm leading-6.5 font-bold text-paper tabular-nums"
                    :datetime="String(row.year)"
                    >{{ row.year }}</time
                  >
                </li>
                <li v-else class="grid grid-cols-[56px_10px_minmax(0,1fr)]">
                  <time
                    class="tabular-nums"
                    :class="index < timeline.length - 1 && 'pb-6'"
                    :datetime="row.point.recordedAt"
                  >
                    <span class="block leading-5 font-bold"
                      >{{ formatDayMonth(row.point.recordedAt)
                      }}<span v-if="hasYearMarks" class="sr-only">{{
                        yearOf(row.point.recordedAt)
                      }}</span></span
                    >
                    <span class="mt-meta block text-caption text-mute">{{
                      formatTime(row.point.recordedAt)
                    }}</span>
                  </time>
                  <div class="relative" aria-hidden="true">
                    <!-- The line runs from this dot to the next one (10 px = the dot's centre below the top of the row, which the next row's dot has too). The gap between the points is padding of the time and content cells, so this cell spans the whole row.. -->
                    <span
                      v-if="index < timeline.length - 1"
                      class="absolute top-2.5 -bottom-2.5 left-1/2 w-0.5 -translate-x-1/2 bg-soft"
                    ></span>
                    <span class="absolute top-[5px] left-0 size-2.5 rounded-full bg-ink"></span>
                  </div>
                  <div class="min-w-0 pl-5" :class="index < timeline.length - 1 && 'pb-6'">
                    <p :id="`history-${index}`" class="leading-5 font-semibold">
                      {{ row.point.user }}
                    </p>
                    <p
                      v-if="row.point.transferredAt"
                      class="mt-meta text-caption text-mute tabular-nums"
                    >
                      übertragen {{ formatDayMonthTime(row.point.transferredAt) }}
                    </p>
                    <!-- Each block is framed (faint border, no lines between the rows) so that the rows of one point read as a group; name and "übertragen" stay above it. The width (36 rem) makes up for the border and the inner padding, so that the longest attribute name fits on one line; the fixed 2 : 3 columns would otherwise put name and value further apart. -->
                    <KeyValueRows
                      :item="row.point.items.find((pointItem) => isOwn(pointItem))"
                      framed
                      class="mt-2 [--pad:12px] sm:max-w-[36rem]"
                      :labelledby="`history-${index}`"
                    >
                      <!-- A beam shows up in the history of its stem only as created (all else is in its own history). -->
                      <div
                        v-for="beam in row.point.items.filter((pointItem) => !isOwn(pointItem))"
                        :key="beam.timber_item_id"
                        class="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-4 px-[var(--pad,0px)] py-1.5 max-sm:grid-cols-1 max-sm:py-2"
                      >
                        <dt class="text-caption font-semibold wrap-anywhere text-mute">
                          Balken{{ ' ' }}
                          <RouterLink
                            v-if="normalizeTag(beam.label)"
                            :to="itemRoute(normalizeTag(beam.label)!)"
                            class="underline"
                            ><FormattedTag :tag-number="beam.label"
                          /></RouterLink>
                          <template v-else>{{ beam.label }}</template>
                        </dt>
                        <dd class="text-sm wrap-anywhere text-ink max-sm:mt-0.5">angelegt</dd>
                      </div>
                    </KeyValueRows>
                  </div>
                </li>
              </template>
            </ol>
          </details>
        </div>
      </div>
    </template>
  </main>
</template>
