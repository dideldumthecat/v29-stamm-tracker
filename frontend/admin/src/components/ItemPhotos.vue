<script setup lang="ts">
import { computed, ref, useTemplateRef } from 'vue'
import { ImageIcon, ImageOffIcon } from '@lucide/vue'

import { formatRecent } from '@v29/shared/time'
import PhotoGallery from '@/components/PhotoGallery.vue'
import type { PhotoRecord } from '@/detail'
import { photoUrl } from '@/photos'
import { useSizeVariable } from '@/sizeVariable'

const props = defineProps<{ photos: PhotoRecord[]; tag: string }>()
defineEmits<{ deleted: [] }>()
const ids = computed(() => props.photos.map((photo) => photo.id))

// The photo area (also for the empty and the not-uploaded state): takes the height the block around it has left, at least 240 px
const stage = 'relative min-h-60 w-full flex-1 overflow-hidden'

const selected = ref(0)
const galleryOpen = ref(false)
// The rows of thumbnails: what they take is taken off the height the page allows for the whole frame (`--photos-max`).
useSizeVariable(useTemplateRef<HTMLElement>('thumbnails'), '--photo-thumbs-height', 'height')
// A photo can be recorded before its file is uploaded: the file answers 404, the image fails to load.
const missing = ref(new Set<string>())
const markMissing = (id: string) => (missing.value = new Set(missing.value).add(id))
</script>

<template>
  <!-- One frame around photo, caption and thumbnails. -->
  <section aria-label="Fotos" class="flex flex-col rounded-xl border border-line p-3">
    <!-- Photo and caption have a fixed height (frame 500 px, from 900 px on 600 px, without thumbnails); the thumbnails add to it.
         From 900 px on it gives way if the frame would be higher than the page allows; `min-h-fit` keeps the photo area at its minimum. -->
    <div
      class="flex h-[474px] min-h-fit flex-col min-[900px]:h-[min(574px,calc(var(--photos-max,100dvh)-26px-var(--photo-thumbs-height,0px)))]"
    >
      <!-- No photos: nothing to click. -->
      <div
        v-if="!ids.length"
        role="img"
        aria-label="Noch keine Fotos"
        :class="[stage, 'flex flex-col items-center justify-center gap-3 text-dim']"
      >
        <ImageOffIcon :size="64" :stroke-width="1.5" aria-hidden="true" />
        <p aria-hidden="true">Noch keine Fotos</p>
      </div>
      <template v-else>
        <div
          v-if="missing.has(ids[selected])"
          :class="[stage, 'flex flex-col items-center justify-center gap-3 text-dim']"
        >
          <ImageIcon :size="64" :stroke-width="1.5" aria-hidden="true" />
          <p>Foto noch nicht hochgeladen</p>
        </div>
        <!-- The whole photo area opens the gallery; the cursor is the only hint. object-contain: the photo is never cropped.
           The image is positioned, so its own size does not count towards the height of the frame. -->
        <button
          v-else
          type="button"
          :class="[stage, 'cursor-zoom-in']"
          aria-label="Foto vergrößern"
          @click="galleryOpen = true"
        >
          <img
            :key="ids[selected]"
            :src="photoUrl(ids[selected])"
            alt=""
            class="absolute inset-0 size-full object-contain"
            @error="markMissing(ids[selected])"
          />
        </button>

        <!-- shrink-0: only the photo area gives way. -->
        <p class="mt-2 shrink-0 text-center text-caption text-mute tabular-nums">
          Foto {{ selected + 1 }} von {{ ids.length }} ·
          {{ formatRecent(photos[selected].taken_at) }}
        </p>
      </template>
    </div>

    <div
      v-if="ids.length > 1"
      ref="thumbnails"
      class="flex shrink-0 flex-wrap justify-center gap-2 pt-3"
    >
      <button
        v-for="(id, position) in ids"
        :key="id"
        type="button"
        class="group flex flex-col items-center gap-1"
        :aria-label="`Foto ${position + 1}`"
        :aria-pressed="position === selected"
        @click="selected = position"
      >
        <span
          v-if="missing.has(id)"
          class="flex size-16 items-center justify-center rounded-lg bg-soft min-[900px]:size-12"
        >
          <ImageIcon :size="20" class="text-dim" aria-hidden="true" />
        </span>
        <img
          v-else
          :src="photoUrl(id)"
          alt=""
          class="size-16 rounded-lg object-cover group-hover:opacity-100 min-[900px]:size-12"
          :class="position === selected ? '' : 'opacity-75'"
          @error="markMissing(id)"
        />
        <!-- Always there, so the thumbnails do not jump when the selection changes -->
        <span
          class="h-[3px] w-full rounded-full"
          :class="position === selected ? 'bg-ink' : 'bg-transparent'"
          aria-hidden="true"
        />
      </button>
    </div>

    <PhotoGallery
      v-if="galleryOpen"
      v-model:index="selected"
      :photos="photos"
      :tag="tag"
      :missing="missing"
      @broken="markMissing"
      @deleted="$emit('deleted')"
      @close="galleryOpen = false"
    />
  </section>
</template>
