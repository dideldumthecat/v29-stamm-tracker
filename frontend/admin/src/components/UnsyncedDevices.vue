<script setup lang="ts">
import type { DashboardUnsyncedDevicesSection } from '@/api/contract'
import { ClockExclamationPointIcon } from '@lucide/vue'

import AlertCard from '@/components/AlertCard.vue'
import { formatRecent, useNow } from '@v29/shared/time'

/** The card "Länger nicht synchronisiert": one row per device, the user's name only in the first row of their devices. */
defineProps<{ section: DashboardUnsyncedDevicesSection }>()
const now = useNow()
</script>

<template>
  <AlertCard
    :id="`section-${section.key}`"
    title="Länger nicht synchronisiert"
    description="Daten liegen seit über 24 Stunden nur auf diesen Geräten."
    :icon="ClockExclamationPointIcon"
  >
    <div class="overflow-x-auto">
      <table class="w-full min-w-176 text-detail tabular-nums">
        <thead>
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
          class="border-t border-soft"
        >
          <tr v-for="(device, index) in user.devices" :key="device.install_id">
            <td class="py-2 pr-3 font-bold">{{ index === 0 ? user.name : '' }}</td>
            <td class="px-3 py-2">{{ device.label ?? 'Unbekanntes Gerät' }}</td>
            <td class="px-3 py-2 text-right">{{ device.pending_entries || '–' }}</td>
            <td class="px-3 py-2 text-right">{{ device.pending_photos || '–' }}</td>
            <td class="px-3 py-2">{{ formatRecent(device.oldest_pending_at, now) }}</td>
            <td class="py-2 pl-3" :class="!device.last_synced_at && 'text-mute'">
              {{ device.last_synced_at ? formatRecent(device.last_synced_at, now) : 'unbekannt' }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </AlertCard>
</template>
