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
import { KeyRoundIcon, LogOutIcon, SettingsIcon } from '@lucide/vue'

import { user } from '@/auth'
import { settingsPages } from '@/navigation'

/**
 * The gear in the header. It opens a menu (Reka UI DropdownMenu, as the filter pop-ups are Reka UI too): signed in, the pages of the
 * administration of the system and "Abmelden"; for a visitor only "Anmelden". The menu is not modal, so the page does not lock its
 * scrolling. On the login and on a settings page the gear is white like the active item of the navigation.
 */
defineEmits<{ signOut: [] }>()

const route = useRoute()
const itemClass = 'flex h-11 items-center gap-2 rounded-md px-3 data-highlighted:bg-well'
const gearClass = computed(() => [
  'flex size-11 items-center justify-center rounded-lg',
  (route.name === 'login' || settingsPages.some((item) => item.to.name === route.name)) &&
    'bg-paper text-ink',
])
</script>

<template>
  <DropdownMenuRoot :modal="false">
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
        <template v-if="user">
          <DropdownMenuItem v-for="item in settingsPages" :key="item.label" as-child>
            <RouterLink :to="item.to" :class="[itemClass, 'aria-[current=page]:font-bold']">
              {{ item.label }}
            </RouterLink>
          </DropdownMenuItem>
          <DropdownMenuSeparator class="my-1 h-px bg-line" />
          <DropdownMenuItem :class="[itemClass, 'cursor-pointer']" @select="$emit('signOut')">
            <LogOutIcon aria-hidden="true" />
            Abmelden
          </DropdownMenuItem>
        </template>
        <DropdownMenuItem v-else as-child>
          <RouterLink :to="{ name: 'login' }" :class="itemClass">
            <KeyRoundIcon aria-hidden="true" />
            Anmelden
          </RouterLink>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
