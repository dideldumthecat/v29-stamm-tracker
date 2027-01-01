<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  ImageIcon,
  MinusIcon,
  PlusIcon,
  RefreshCwIcon,
  Trash2Icon,
  XIcon,
} from '@lucide/vue'

import { formatRecent } from '@v29/shared/time'
import { user } from '@/auth'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { photoFileName, plaqueTag, type PhotoRecord } from '@/detail'
import { deletePhoto, photoUrl, replacePhoto } from '@/photos'
import { useImageCorner } from '@/useImageCorner'
import { usePhotoGestures } from '@/usePhotoGestures'

const props = defineProps<{
  photos: PhotoRecord[]
  /** "104", "104-C": names the download and the heading. */
  tag: string
  /** Photos whose file did not load (not uploaded yet). */
  missing: Set<string>
}>()
const index = defineModel<number>('index', { required: true })
const emit = defineEmits<{ close: []; broken: [id: string]; deleted: [] }>()

const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const viewport = useTemplateRef<HTMLElement>('viewport')
const image = useTemplateRef<HTMLImageElement>('image')
const strip = useTemplateRef<HTMLElement>('strip')

const ids = computed(() => props.photos.map((photo) => photo.id))
const id = computed(() => ids.value[index.value])
const isMissing = computed(() => props.missing.has(id.value))
const kind = computed(() => (props.tag.includes('-') ? 'Balken' : 'Stamm'))

// Opened with the native modal: Esc, the backdrop and focus handling come with it.
onMounted(() => {
  if (dialog.value && !dialog.value.open) dialog.value.showModal?.()
  showThumbnail('instant')
})

// Centers the thumbnail of the current photo as far as the ends allow. Not `scrollIntoView`: it would scroll the dialog and the page too.
function showThumbnail(behavior: ScrollBehavior) {
  const frame = strip.value
  const thumbnail = frame?.children[index.value]
  if (!frame || !thumbnail) return
  const box = thumbnail.getBoundingClientRect()
  const left =
    frame.scrollLeft +
    box.left -
    frame.getBoundingClientRect().left -
    (frame.clientWidth - box.width) / 2
  // The optional call is for jsdom, which has no scrollTo
  frame.scrollTo?.({ left, behavior })
}
watch(
  index,
  () => {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    showThumbnail(still ? 'instant' : 'smooth')
  },
  { flush: 'post' },
)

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
const downloadPosition = useImageCorner(viewport, image, zoom, pan)

// Replacing and deleting (administrators only; `user` is null for visitors). Both ask first.
const picker = useTemplateRef<HTMLInputElement>('picker')
const askReplace = ref(false)
const askDelete = ref(false)
const replacement = shallowRef<File>()
const busy = ref(false)
const failure = ref('')
watch(index, () => (failure.value = ''))

function onPick(event: Event) {
  const input = event.target as HTMLInputElement
  replacement.value = input.files?.[0]
  // Emptied, so that picking the same file again is a change too.
  input.value = ''
  askReplace.value = !!replacement.value
}

async function change(action: () => Promise<void>, message: string) {
  busy.value = true
  failure.value = ''
  try {
    await action()
  } catch {
    failure.value = message
  } finally {
    busy.value = false
  }
}
const replace = () =>
  change(async () => {
    await replacePhoto(id.value, replacement.value!)
    reset()
  }, 'Das Foto konnte nicht ersetzt werden.')
const remove = () =>
  change(async () => {
    await deletePhoto(id.value)
    emit('deleted')
  }, 'Das Foto konnte nicht gelöscht werden.')

function onKeydown(event: KeyboardEvent) {
  if (askReplace.value || askDelete.value) return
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
    class="m-0 size-full max-h-none max-w-none touch-none flex-col overflow-hidden border-0 bg-[#000] p-0 pr-(--inset-right) pl-(--inset-left) text-paper select-none backdrop:bg-[#000] open:flex"
    aria-label="Fotogalerie"
    @close="emit('close')"
    @keydown="onKeydown"
  >
    <!-- Below 900 px: heading and close button, then the zoom buttons centered between two equal columns. -->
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
        <div
          v-if="user && !isMissing"
          class="flex items-center gap-1 max-[900px]:col-span-3 max-[900px]:row-start-3 max-[900px]:justify-center"
        >
          <button
            type="button"
            :class="iconButton"
            class="focus-visible:outline-paper"
            aria-label="Foto ersetzen"
            title="Foto ersetzen"
            :disabled="busy"
            @click="picker?.click()"
          >
            <RefreshCwIcon :size="20" aria-hidden="true" />
          </button>
          <button
            type="button"
            :class="iconButton"
            class="focus-visible:outline-paper"
            aria-label="Foto löschen"
            title="Foto löschen"
            :disabled="busy"
            @click="askDelete = true"
          >
            <Trash2Icon :size="20" aria-hidden="true" />
          </button>
          <input ref="picker" type="file" accept="image/*" class="hidden" @change="onPick" />
        </div>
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
    <p v-if="busy || failure" role="status" class="px-4 pb-2 text-center">
      {{ busy ? 'Wird gespeichert …' : failure }}
    </p>

    <div class="relative min-h-0 flex-1">
      <div
        ref="viewport"
        class="absolute inset-0 flex touch-none items-center justify-center overflow-hidden"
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
          :src="photoUrl(id)"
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
      <!-- Beside the frame of the photo, not inside: pressing it is no gesture on the photo. The global focus ring is dark: here white on a black rim. -->
      <a
        v-if="!isMissing"
        class="absolute flex size-11 items-center justify-center rounded-lg border border-paper/60 bg-[#000]/55 text-paper focus-visible:shadow-[0_0_0_7px_#000] focus-visible:outline-paper"
        :style="downloadPosition"
        :href="photoUrl(id)"
        :download="photoFileName(tag, index + 1)"
        aria-label="Herunterladen"
      >
        <DownloadIcon :size="20" aria-hidden="true" />
      </a>
    </div>

    <div
      v-if="ids.length > 1"
      ref="strip"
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
          :src="photoUrl(photo)"
          alt=""
          draggable="false"
          class="size-full object-contain"
          @error="emit('broken', photo)"
        />
      </button>
    </div>

    <ConfirmDialog
      v-model:open="askReplace"
      title="Foto ersetzen?"
      confirm="Ersetzen"
      cancel="Abbrechen"
      :to="dialog ?? undefined"
      @confirm="replace"
    >
      Das bisherige Bild wird mit „{{ replacement?.name }}“ überschrieben und lässt sich nicht
      wiederherstellen.
    </ConfirmDialog>
    <ConfirmDialog
      v-model:open="askDelete"
      title="Foto löschen?"
      confirm="Löschen"
      cancel="Abbrechen"
      danger
      :to="dialog ?? undefined"
      @confirm="remove"
    >
      Die Bilddatei wird endgültig entfernt. Im Verlauf erscheint die Entfernung.
    </ConfirmDialog>
  </dialog>
</template>
