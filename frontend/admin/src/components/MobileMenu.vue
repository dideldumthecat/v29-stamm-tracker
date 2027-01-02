<script setup lang="ts">
import { DialogContent, DialogRoot, DialogTitle, DialogTrigger } from 'reka-ui'
import { onUnmounted, ref, useId, watch } from 'vue'
import { useRoute } from 'vue-router'
import { KeyRoundIcon, LogOutIcon, MenuIcon, XIcon } from '@lucide/vue'

import { user } from '@/auth'
import { navigation, settingsPages } from '@/navigation'

/**
 * The menu of the header below `lg`: a button and a panel that drops down from the header over the dimmed page (Reka UI Dialog,
 * not modal, so that the button stays usable: Escape, a tap outside and the focus come with it). A panel taller than the window below the
 * header scrolls itself.
 */
defineProps<{ canRead: boolean }>()
defineEmits<{ signOut: [] }>()

const open = ref(false)
const close = () => (open.value = false)

const route = useRoute()
watch(() => route.fullPath, close)

// From `lg` on the header shows everything itself (the breakpoint of Tailwind's `lg`)
const wide = window.matchMedia('(min-width: 64rem)')
wide.addEventListener('change', close)
onUnmounted(() => wide.removeEventListener('change', close))

const headingId = useId()
const itemClass =
  'flex h-12 items-center gap-2.5 rounded-lg px-3.5 aria-[current=page]:bg-paper aria-[current=page]:text-ink'
</script>

<template>
  <DialogRoot v-model:open="open" :modal="false">
    <!-- Pulled out by the padding of the 44 px button so that the icon ends at the column edge -->
    <DialogTrigger
      class="-mr-2.5 flex size-11 items-center justify-center rounded-lg lg:hidden"
      :aria-label="open ? 'Menü schließen' : 'Menü öffnen'"
    >
      <component :is="open ? XIcon : MenuIcon" aria-hidden="true" />
    </DialogTrigger>
    <!-- Behind the content of the header, over the page. Its click handler also makes iOS report taps on it. -->
    <div v-if="open" data-backdrop class="fixed inset-0 -z-10 bg-ink/50 lg:hidden" @click="close" />
    <DialogContent
      class="absolute inset-x-0 top-full max-h-[calc(100dvh-var(--header-height,0px))] overflow-y-auto overscroll-contain bg-ink pt-1.5 pb-3 lg:hidden"
      :aria-describedby="undefined"
    >
      <DialogTitle class="sr-only">Menü</DialogTitle>
      <!-- Every entry closes the menu, the current page too (there the route does not change) -->
      <div class="page-column" @click="($event.target as Element).closest('a, button') && close()">
        <nav v-if="canRead" aria-label="Hauptnavigation" class="flex flex-col gap-1">
          <RouterLink v-for="item in navigation" :key="item.label" :to="item.to" :class="itemClass">
            {{ item.label }}
          </RouterLink>
        </nav>
        <nav v-if="user" :aria-labelledby="headingId" class="mt-3 border-t border-paper/25 pt-4">
          <div :id="headingId" class="px-3.5 pb-1 text-caption text-paper/75">Verwaltung</div>
          <div class="grid grid-cols-2 gap-1">
            <RouterLink
              v-for="item in settingsPages"
              :key="item.label"
              :to="item.to"
              :class="itemClass"
            >
              {{ item.label }}
            </RouterLink>
          </div>
        </nav>
        <div :class="(canRead || user) && 'mt-3 border-t border-paper/25 pt-2'">
          <button
            v-if="user"
            type="button"
            :class="[itemClass, 'w-full']"
            @click="$emit('signOut')"
          >
            <LogOutIcon aria-hidden="true" />
            Abmelden
          </button>
          <RouterLink v-else :to="{ name: 'login' }" :class="itemClass">
            <KeyRoundIcon aria-hidden="true" />
            Anmelden
          </RouterLink>
        </div>
      </div>
    </DialogContent>
  </DialogRoot>
</template>
