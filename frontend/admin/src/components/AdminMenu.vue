<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { LogOutIcon, SettingsIcon } from '@lucide/vue'

import { user } from '@/auth'

/**
 * The gear in the header. Signed in, it opens the pages of the administration of the system and "Abmelden" (Reka UI DropdownMenu, as
 * the filter pop-ups are Reka UI too); for a visitor it is the link to the sign-in. On one of its pages the gear is white like the
 * active item of the navigation.
 */
defineEmits<{ signOut: [] }>()

const route = useRoute()
const items = [
  { label: 'Nutzer', to: { name: 'users' } },
  { label: 'Gruppen', to: { name: 'groups' } },
  { label: 'Merkmale', to: { name: 'attributes' } },
  { label: 'Polter', to: { name: 'pileData' } },
]
const gearClass = computed(() => [
  'flex size-11 items-center justify-center rounded-lg',
  (route.name === 'login' || items.some((item) => item.to.name === route.name)) &&
    'bg-paper text-ink',
])
</script>

<template>
  <DropdownMenuRoot v-if="user">
    <DropdownMenuTrigger :class="gearClass" aria-label="Verwaltung" title="Verwaltung">
      <SettingsIcon aria-hidden="true" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        align="end"
        :side-offset="4"
        :collision-padding="8"
        class="z-60 min-w-44 rounded-lg border-2 border-ink bg-paper p-1 text-base text-ink"
      >
        <DropdownMenuItem v-for="item in items" :key="item.label" as-child>
          <RouterLink
            :to="item.to"
            class="flex h-11 items-center rounded-md px-3 aria-[current=page]:font-bold data-highlighted:bg-well"
          >
            {{ item.label }}
          </RouterLink>
        </DropdownMenuItem>
        <DropdownMenuSeparator class="my-1 h-px bg-line" />
        <DropdownMenuItem
          class="flex h-11 cursor-pointer items-center gap-2 rounded-md px-3 data-highlighted:bg-well"
          @select="$emit('signOut')"
        >
          <LogOutIcon aria-hidden="true" />
          Abmelden
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
  <RouterLink
    v-else
    :to="{ name: 'login' }"
    :class="gearClass"
    aria-label="Verwaltung"
    title="Verwaltung"
  >
    <SettingsIcon aria-hidden="true" />
  </RouterLink>
</template>
