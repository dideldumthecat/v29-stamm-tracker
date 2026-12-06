<script setup lang="ts">
import type { Component } from 'vue'

/**
 * The frame of a card that points at something to look after (dashboard): red border, red bold title with a symbol, a grey
 * line below, the content in the slot. Every kind of irregularity gets its own card in this form, each in a row of its own.
 */
defineProps<{ id: string; title: string; description?: string; icon: Component }>()
</script>

<template>
  <section :aria-labelledby="id" class="card border-alert p-4 inset-ring inset-ring-alert sm:p-6">
    <h2 :id="id" class="flex items-center gap-2 text-label font-bold text-alert">
      <component :is="icon" :size="22" class="shrink-0" aria-hidden="true" />{{ title }}
    </h2>
    <p v-if="description" class="mt-1 text-caption text-mute">{{ description }}</p>
    <div class="mt-4"><slot /></div>
  </section>
</template>
