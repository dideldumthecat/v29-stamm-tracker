<script setup lang="ts">
import type { DashboardUnsyncedDevicesSection } from '@/api/contract'

import { formatRecent, useNow } from '@v29/shared/time'

/** The content of the alert "Länger nicht synchronisiert": one row per device, the user's name only in the first row of their devices. Narrow, each row stacks and every value carries its name. */
defineProps<{ section: DashboardUnsyncedDevicesSection }>()
const now = useNow()
</script>

<template>
  <div class="overflow-x-auto">
    <table class="w-full text-detail tabular-nums max-lg:block lg:min-w-176">
      <!-- Stacked, the names stand in the rows: the header stays for the screen reader only -->
      <thead class="max-lg:sr-only">
        <tr class="text-left text-caption font-semibold text-mute">
          <th scope="col" class="pr-3 pb-2">Nutzer</th>
          <th scope="col" class="px-3 pb-2">Gerät</th>
          <th scope="col" class="px-3 pb-2 text-right">Einträge</th>
          <th scope="col" class="px-3 pb-2 text-right">Fotos</th>
          <th scope="col" class="px-3 pb-2">Offen seit</th>
          <th scope="col" class="pb-2 pl-3">Letzter Sync</th>
        </tr>
      </thead>
      <!-- A body per user: the line between two users is the only one -->
      <tbody
        v-for="user in section.users"
        :key="user.devices[0]!.install_id"
        class="border-t border-soft max-lg:block"
      >
        <tr
          v-for="(device, index) in user.devices"
          :key="device.install_id"
          class="max-lg:block max-lg:py-2"
        >
          <td
            class="py-2 pr-3 font-bold max-lg:block max-lg:p-0"
            :class="index > 0 && 'max-lg:hidden'"
          >
            {{ index === 0 ? user.name : '' }}
          </td>
          <td class="px-3 py-2 wrap-anywhere max-lg:block max-lg:p-0">
            {{ device.label ?? 'Unbekanntes Gerät' }}
          </td>
          <td class="px-3 py-2 text-right max-lg:block max-lg:p-0 max-lg:text-left">
            <span class="text-mute lg:hidden">Einträge </span>{{ device.pending_entries || '–' }}
          </td>
          <td class="px-3 py-2 text-right max-lg:block max-lg:p-0 max-lg:text-left">
            <span class="text-mute lg:hidden">Fotos </span>{{ device.pending_photos || '–' }}
          </td>
          <td class="px-3 py-2 max-lg:block max-lg:p-0">
            <span class="text-mute lg:hidden">Offen seit </span
            >{{ formatRecent(device.oldest_pending_at, now) }}
          </td>
          <td
            class="py-2 pl-3 max-lg:block max-lg:p-0"
            :class="!device.last_synced_at && 'text-mute'"
          >
            <span class="text-mute lg:hidden">Letzter Sync </span
            >{{ device.last_synced_at ? formatRecent(device.last_synced_at, now) : 'unbekannt' }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
