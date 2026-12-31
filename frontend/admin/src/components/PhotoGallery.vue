<script setup lang="ts">
import { computed, onMounted, useTemplateRef, watch } from 'vue'
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  ImageIcon,
  MinusIcon,
  PlusIcon,
  XIcon,
} from '@lucide/vue'

import { formatRecent } from '@v29/shared/time'
import { photoFileName, plaqueTag, type PhotoRecord } from '@/detail'
import { usePhotoGestures } from '@/usePhotoGestures'

const props = defineProps<{
  photos: PhotoRecord[]
  /** "104", "104-C": names the download and the heading. */
  tag: string
  /** Photos whose file did not load (not uploaded yet). */
  missing: Set<string>
}>()
const index = defineModel<number>('index', { required: true })
const emit = defineEmits<{ close: []; broken: [id: string] }>()

const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const viewport = useTemplateRef<HTMLElement>('viewport')
const image = useTemplateRef<HTMLImageElement>('image')

const ids = computed(() => props.photos.map((photo) => photo.id))
const id = computed(() => ids.value[index.value])
const isMissing = computed(() => props.missing.has(id.value))
const kind = computed(() => (props.tag.includes('-') ? 'Balken' : 'Stamm'))

// Opened with the native modal: Esc, the backdrop and focus handling come with it.
onMounted(() => {
  if (dialog.value && !dialog.value.open) dialog.value.showModal?.()
})

const go = (step: number) => {
  const next = index.value + step
  if (next >= 0 && next < ids.value.length) index.value = next
}

const {
  zoom,
  pan,
  reset,
  stepZoom,
  onWheel,
  onDoubleClick,
  onPointerDown,
  onPointerMove,
  onPointerUp,
} = usePhotoGestures(viewport, image, { swipe: go, swipeDown: () => dialog.value?.close() })
watch(index, () => reset())

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowLeft') go(-1)
  else if (event.key === 'ArrowRight') go(1)
  else if (event.key === '+' || event.key === '=') stepZoom(1)
  else if (event.key === '-') stepZoom(-1)
  else return
  event.preventDefault()
}

const round = (value: number) => Math.round(value * 100)
const iconButton =
  'flex size-11 shrink-0 items-center justify-center rounded-lg text-paper enabled:active:bg-paper/20 hover:bg-paper/15 disabled:text-mute'
</script>

<template>
  <dialog
    ref="dialog"
    class="m-0 size-full max-h-none max-w-none touch-none flex-col overflow-hidden border-0 bg-[#000] p-0 pr-(--inset-right) pl-(--inset-left) text-paper backdrop:bg-[#000] open:flex"
    aria-label="Fotogalerie"
    @close="emit('close')"
    @keydown="onKeydown"
  >
    <!-- Below 900 px: heading and close button, then the zoom buttons centered between two equal columns, the download at the left. -->
    <header
      class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 max-[900px]:grid max-[900px]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] max-[900px]:gap-x-2"
    >
      <p
        class="text-faint tabular-nums max-[900px]:col-span-2 max-[900px]:col-start-1 max-[900px]:row-start-1"
      >
        <span class="max-[900px]:block max-[900px]:text-paper">
          {{ kind }} <strong class="font-bold text-paper">{{ plaqueTag(tag) }}</strong>
        </span>
        <span class="max-[900px]:hidden">{{ ' · ' }}</span>
        <span class="max-[900px]:block max-[900px]:text-caption">
          Foto {{ index + 1 }} von {{ ids.length }} · {{ formatRecent(photos[index].taken_at) }}
        </span>
      </p>
      <div class="flex items-center gap-1 max-[900px]:contents">
        <div class="flex items-center gap-1 max-[900px]:col-start-2 max-[900px]:row-start-2">
          <button type="button" :class="iconButton" aria-label="Verkleinern" @click="stepZoom(-1)">
            <MinusIcon :size="22" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="h-11 min-w-14 rounded-lg px-2 text-center tabular-nums hover:bg-paper/15"
            :aria-label="`Zoom ${round(zoom)} %, auf Einpassen zurücksetzen`"
            @click="reset"
          >
            {{ round(zoom) }} %
          </button>
          <button type="button" :class="iconButton" aria-label="Vergrößern" @click="stepZoom(1)">
            <PlusIcon :size="22" aria-hidden="true" />
          </button>
        </div>
        <span class="mx-2 h-6 w-px bg-mute max-[900px]:hidden" aria-hidden="true" />
        <component
          :is="isMissing ? 'span' : 'a'"
          class="flex h-11 items-center gap-2 rounded-lg bg-paper px-4 font-bold text-ink max-[900px]:col-start-1 max-[900px]:row-start-2 max-[900px]:w-11 max-[900px]:justify-center max-[900px]:justify-self-start max-[900px]:px-0"
          :class="{ 'opacity-40': isMissing }"
          :href="isMissing ? undefined : `/api/photos/${id}`"
          :download="isMissing ? undefined : photoFileName(tag, index + 1)"
          :aria-disabled="isMissing || undefined"
          aria-label="Herunterladen"
        >
          <DownloadIcon :size="20" aria-hidden="true" />
          <span class="max-[900px]:hidden">Herunterladen</span>
        </component>
        <button
          type="button"
          :class="iconButton"
          class="max-[900px]:col-start-3 max-[900px]:row-start-1 max-[900px]:justify-self-end"
          aria-label="Schließen"
          @click="dialog?.close()"
        >
          <XIcon :size="22" aria-hidden="true" />
        </button>
      </div>
    </header>

    <div class="relative min-h-0 flex-1">
      <div
        ref="viewport"
        class="absolute inset-0 flex touch-none items-center justify-center overflow-hidden select-none"
        :class="zoom > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'"
        @wheel.prevent="onWheel"
        @dblclick="onDoubleClick"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
      >
        <div v-if="isMissing" class="flex flex-col items-center gap-3 text-faint">
          <ImageIcon :size="64" :stroke-width="1.5" aria-hidden="true" />
          <p>Foto noch nicht hochgeladen</p>
        </div>
        <img
          v-else
          :key="id"
          ref="image"
          :src="`/api/photos/${id}`"
          :alt="`Foto ${index + 1} von ${ids.length}`"
          draggable="false"
          class="max-h-full max-w-full"
          :style="{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }"
          @error="emit('broken', id)"
        />
      </div>
      <button
        type="button"
        :class="iconButton"
        class="absolute top-1/2 left-3 -translate-y-1/2 bg-[#000]/60 max-[900px]:hidden"
        aria-label="Vorheriges Foto"
        :disabled="index === 0"
        @click="go(-1)"
      >
        <ChevronLeftIcon :size="28" aria-hidden="true" />
      </button>
      <button
        type="button"
        :class="iconButton"
        class="absolute top-1/2 right-3 -translate-y-1/2 bg-[#000]/60 max-[900px]:hidden"
        aria-label="Nächstes Foto"
        :disabled="index === ids.length - 1"
        @click="go(1)"
      >
        <ChevronRightIcon :size="28" aria-hidden="true" />
      </button>
    </div>

    <div
      v-if="ids.length > 1"
      class="flex touch-pan-x justify-center-safe gap-2 overflow-x-auto overscroll-x-contain px-4 py-3"
    >
      <button
        v-for="(photo, position) in ids"
        :key="photo"
        type="button"
        class="flex h-[66px] w-[88px] shrink-0 items-center justify-center overflow-hidden rounded-md border-2 bg-ink"
        :class="
          position === index ? 'border-paper' : 'border-transparent opacity-60 hover:opacity-100'
        "
        :aria-label="`Foto ${position + 1}`"
        :aria-pressed="position === index"
        @click="index = position"
      >
        <ImageIcon v-if="missing.has(photo)" :size="24" class="text-faint" aria-hidden="true" />
        <img
          v-else
          :src="`/api/photos/${photo}`"
          alt=""
          class="size-full object-contain"
          @error="emit('broken', photo)"
        />
      </button>
    </div>
  </dialog>
</template>
