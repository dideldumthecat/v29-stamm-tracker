<script setup lang="ts">
import { computed, ref } from 'vue'
import { ExternalLinkIcon } from '@lucide/vue'
import type { PileCardSection } from '@/api/contract'

import InfoPopover from '@/components/InfoPopover.vue'
import { formatTwoDecimals, LINE_PART_CLASSES, numberParts } from '@/keyFigures'
import { progressText, stemsText } from '@/pileCard'
import { formatVolume, mapUrl } from '@/piles'

/**
 * The card of one pile on the page "Polter": progress and yield side by side (stacked below `lg`).
 * All numbers come from the server; the card only formats them and sizes the progress bar.
 */
const props = defineProps<{ section: PileCardSection }>()

const notesOpen = ref(false)
const map = computed(() => mapUrl(props.section))
const progress = computed(() => props.section.progress)
const processed = computed(() => progress.value.sawn + progress.value.not_sawable)
/**
 * The three figures of "Ausbeute", all white tiles. The squares before the sizes are the legend of the weekly charts on the dashboard
 * (the colours of their columns); the line below the number is the share of the size among the sawn beams.
 */
const figures = computed(() => {
  const beams = props.section.beams
  const sawnTimber = props.section.sawn_timber_m3
  const labels = props.section.size_labels
  const total = beams.large + beams.small
  const share = (count: number) =>
    total === 0 ? null : `${Math.round((count / total) * 100)} % der Balken`
  return [
    {
      key: 'large',
      label: labels.large,
      marker: 'bg-beam-large',
      value: beams.large,
      unit: 'Balken',
      secondary: share(beams.large),
    },
    {
      key: 'small',
      label: labels.small,
      marker: 'bg-beam-small',
      value: beams.small,
      unit: 'Balken',
      secondary: share(beams.small),
    },
    {
      key: 'sawn-timber',
      label: 'Schnittholz',
      marker: null,
      value: sawnTimber === null ? null : formatTwoDecimals(sawnTimber),
      unit: 'fm',
      secondary: null,
    },
  ]
})
</script>

<template>
  <section class="card p-4 sm:p-6" :aria-labelledby="`section-${section.key}`">
    <div class="flex items-center">
      <h2 :id="`section-${section.key}`" class="text-lg font-bold">{{ section.label }}</h2>
      <InfoPopover
        v-model:open="notesOpen"
        :button-label="`Erklärung zeigen: ${section.label}`"
        wide
        class="-my-2"
      >
        <dl class="grid gap-x-3 gap-y-2 text-sm sm:grid-cols-[max-content_minmax(0,1fr)]">
          <template v-for="note in section.notes" :key="note.term">
            <dt class="font-semibold text-mute max-sm:not-first:mt-1">{{ note.term }}</dt>
            <dd class="max-sm:-mt-2">{{ note.text }}</dd>
          </template>
        </dl>
      </InfoPopover>
    </div>
    <p class="text-mute" data-subtitle>
      {{ stemsText(section.stems)
      }}<template v-if="section.stacked_volume !== null">
        · {{ formatVolume(section.stacked_volume) }}</template
      ><template v-if="map">
        ·
        <a
          :href="map"
          target="_blank"
          rel="noopener"
          class="inline-flex items-center gap-1.5 underline"
        >
          In OpenStreetMap öffnen
          <ExternalLinkIcon :size="16" aria-hidden="true" />
        </a>
      </template>
    </p>

    <div class="mt-6 grid grid-cols-1 gap-x-12 gap-y-8 lg:grid-cols-2">
      <div data-progress>
        <h3 class="text-label font-bold">Fortschritt</h3>
        <!-- Starts level with the top of the figures of "Ausbeute", sized like their numbers, flush with the right end of the bar -->
        <p class="mt-3 text-right text-[40px] leading-none font-bold tabular-nums max-sm:text-3xl">
          {{ progressText(section) }}
        </p>
        <!-- 2 px white gaps between the parts; the widths are the counts, so the parts are as wide as their share -->
        <div
          class="mt-4 flex h-[18px] gap-0.5"
          role="img"
          :aria-label="`${progress.sawn} gesägt, ${progress.not_sawable} nicht sägbar, ${progress.open} offen`"
        >
          <span
            v-if="progress.sawn"
            class="rounded-xs bg-ink"
            :style="{ flex: `${progress.sawn} 1 0%` }"
          />
          <span
            v-if="progress.not_sawable"
            class="rounded-xs bg-hatched"
            :style="{ flex: `${progress.not_sawable} 1 0%` }"
          />
          <span
            v-if="progress.open"
            class="rounded-xs bg-line"
            :style="{ flex: `${progress.open} 1 0%` }"
          />
        </div>
        <p v-if="processed === 0" class="mt-3 text-mute">Noch kein Stamm verarbeitet</p>
        <ul v-else class="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-mute">
          <li class="flex items-center gap-2">
            <span class="size-3 rounded-xs bg-ink" aria-hidden="true" /><span
              ><b class="text-ink">{{ progress.sawn }}</b> gesägt</span
            >
          </li>
          <li class="flex items-center gap-2">
            <span class="size-3 rounded-xs bg-hatched" aria-hidden="true" /><span
              ><b class="text-ink">{{ progress.not_sawable }}</b> nicht sägbar</span
            >
          </li>
          <li class="flex items-center gap-2">
            <span class="size-3 rounded-xs bg-line" aria-hidden="true" /><span
              ><b class="text-ink">{{ progress.open }}</b> offen</span
            >
          </li>
        </ul>
      </div>

      <div data-yield>
        <h3 class="text-label font-bold">Ausbeute</h3>
        <!-- On a phone the two beam sizes stand side by side and the sawn timber below them over the full width -->
        <dl class="mt-3 grid grid-cols-2 gap-3 sm:flex sm:gap-8">
          <div
            v-for="figure in figures"
            :key="figure.key"
            class="flex min-w-0 flex-col gap-2.5 rounded-xl border border-line bg-paper px-3 py-[18px] sm:max-w-[168px] sm:flex-1 sm:px-5"
            :class="figure.key === 'sawn-timber' && 'max-sm:col-span-2'"
            :data-figure="figure.key"
          >
            <dt class="flex items-center gap-1.5 text-caption font-medium text-mute">
              <span
                v-if="figure.marker"
                aria-hidden="true"
                class="size-2.5 shrink-0"
                :class="figure.marker"
              />
              {{ figure.label }}
            </dt>
            <dd class="text-[40px] leading-none font-bold tabular-nums max-sm:text-3xl">
              <span v-if="figure.value === null" role="img" aria-label="nicht berechenbar">–</span>
              <template v-else>
                {{ figure.value }}<span class="text-base font-medium">&nbsp;{{ figure.unit }}</span>
              </template>
            </dd>
            <!-- One small size for the whole line, 20 px high like the large type it had before: numbers bold, a unit right behind a number in the same colour, the rest grey -->
            <dd v-if="figure.secondary" class="text-sm leading-5 tabular-nums">
              <template v-for="(part, index) in numberParts(figure.secondary)" :key="index">
                <span :class="LINE_PART_CLASSES[part.kind]">{{ part.text }}</span>
              </template>
            </dd>
          </div>
        </dl>
      </div>
    </div>
  </section>
</template>
