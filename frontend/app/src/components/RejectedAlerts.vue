<script setup lang="ts">
import type { SyncResult } from '@/stores/timberItems'
import FormattedTag from '@v29/shared/FormattedTag.vue'

defineProps<{ rejected: SyncResult['rejected'] }>()
</script>

<template>
  <div
    v-for="(entry, index) in rejected"
    :key="index"
    class="max-w-[40ch] rounded-lg border-2 border-ink px-3.5 py-3 text-left text-sm leading-copy"
    role="alert"
  >
    <template v-if="entry.reason === 'attribute_not_visible'">
      Angabe „{{ entry.attributeName }}“<template v-if="entry.tagNumber !== null">
        an {{ entry.isBeam ? 'Balken' : 'Stamm' }}
        <strong class="tabular-nums"><FormattedTag :tag-number="entry.tagNumber" /></strong
      ></template>
      wurde nicht übernommen: Dieses Merkmal ist für dich nicht freigegeben.
    </template>
    <template v-else>
      {{ entry.isBeam ? 'Balken' : 'Stamm' }}
      <strong class="tabular-nums"><FormattedTag :tag-number="entry.tagNumber" /></strong> war
      bereits erfasst. Deine Angaben dazu wurden nicht übernommen. Bitte prüfe die Nummer und
      erfasse fehlende Werte am bestehenden {{ entry.isBeam ? 'Balken' : 'Stamm' }}.
    </template>
  </div>
</template>
