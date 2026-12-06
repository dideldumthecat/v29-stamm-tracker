<script setup lang="ts">
import FormattedTag from '@v29/shared/FormattedTag.vue'

import type { DashboardMissingMidDiameterSection } from '@/api/contract'
import { itemRoute } from '@/detail'

/** The content of the alert "Mittendurchmesser fehlt": every stem as "Stamm 00068", linked to its page, separated by commas. */
defineProps<{ section: DashboardMissingMidDiameterSection }>()
</script>

<template>
  <ul class="flex flex-wrap gap-x-1 text-detail">
    <li v-for="(stem, index) in section.stems" :key="stem.tag ?? index">
      Stamm
      <RouterLink
        v-if="stem.tag"
        :to="itemRoute(stem.tag)"
        class="font-extrabold tracking-tag underline"
        ><FormattedTag :tag-number="stem.tag"
      /></RouterLink>
      <span v-else class="text-mute">ohne Kennung</span
      ><span v-if="index < section.stems.length - 1">,</span>
    </li>
  </ul>
</template>
