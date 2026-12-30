<script setup lang="ts">
import { ref } from 'vue'
import { ClockExclamationPointIcon, TriangleAlertIcon } from '@lucide/vue'
import type { DashboardResponse } from '@/api/contract'

import { formatAgo, useNow } from '@v29/shared/time'
import { ApiError, request } from '@/api/client'
import AlertCard from '@/components/AlertCard.vue'
import DashboardCards from '@/components/DashboardCards.vue'
import DiameterClasses from '@/components/DiameterClasses.vue'
import LoadFailure from '@/components/LoadFailure.vue'
import LoadingStatus from '@/components/LoadingStatus.vue'
import MissingMidDiameter from '@/components/MissingMidDiameter.vue'
import PageHeader from '@/components/PageHeader.vue'
import UnsyncedDevices from '@/components/UnsyncedDevices.vue'
import WeeklyBeamsChart from '@/components/WeeklyBeamsChart.vue'
import WeeklyStemsChart from '@/components/WeeklyStemsChart.vue'

/**
 * The start page: the sections of the answer in their order, drawn by the type of the section. It knows no section or card
 * by key, so a new work step on the server appears here without a change. All numbers and texts come from the server; only the
 * table of diameter classes formats and sorts its raw numbers.
 */
const now = useNow()
const status = ref<'loading' | 'ready' | 'error'>('loading')
const failure = ref(0)
const dashboard = ref<DashboardResponse | null>(null)

async function load() {
  status.value = 'loading'
  try {
    dashboard.value = await request<DashboardResponse>('GET', 'insights/dashboard')
    status.value = 'ready'
  } catch (error) {
    failure.value = error instanceof ApiError ? error.status : 0
    status.value = 'error'
  }
}
void load()

// Only one formula is open at a time, across all sections
const openKey = ref<string | null>(null)
</script>

<template>
  <main class="page-column py-8">
    <PageHeader title="Dashboard">
      <template v-if="dashboard?.last_sync_at" #default
        >Letzter Sync: {{ formatAgo(dashboard.last_sync_at, now) }}</template
      >
    </PageHeader>

    <LoadFailure v-if="status === 'error'" :failure="failure" @retry="load" />
    <LoadingStatus v-else-if="status === 'loading'" role="status" />

    <template
      v-for="(section, index) in status === 'ready' ? dashboard!.sections : []"
      :key="section.key"
    >
      <!-- The alerts stand on top, each in a row of its own and close together; title, description and symbol per kind, the content in the slot -->
      <AlertCard
        v-if="section.type === 'unsynced_devices'"
        :id="`section-${section.key}`"
        :title="section.label"
        :description="section.description"
        :icon="ClockExclamationPointIcon"
        :class="{ 'mt-4': index > 0 }"
      >
        <UnsyncedDevices :section="section" />
      </AlertCard>
      <AlertCard
        v-else-if="section.type === 'missing_mid_diameter'"
        :id="`section-${section.key}`"
        :title="section.label"
        :description="section.description"
        :icon="TriangleAlertIcon"
        :class="{ 'mt-4': index > 0 }"
      >
        <MissingMidDiameter :section="section" />
      </AlertCard>
      <!-- Below another section the next one starts with more room, as in the design; the first one follows the page header -->
      <DiameterClasses
        v-else-if="section.type === 'diameter_classes'"
        :section="section"
        :class="{ 'mt-10': index > 0 }"
      />
      <!-- A chart belongs to the cards above it: the room of a row of cards, not of a new section; nothing to draw before the first processed stem -->
      <template v-else-if="section.type === 'weekly_stems' || section.type === 'weekly_beams'">
        <component
          :is="section.type === 'weekly_stems' ? WeeklyStemsChart : WeeklyBeamsChart"
          v-if="section.weeks.length"
          :section="section"
          class="mt-4"
        />
      </template>
      <DashboardCards
        v-else-if="section.type === 'cards'"
        v-model:open-key="openKey"
        :section="section"
        :class="{ 'mt-10': index > 0 }"
      />
    </template>
  </main>
</template>
