<script setup lang="ts">
/** The head of every overview page: heading, optional intro text and the one gap to the content (the pages set none of their own). */
defineProps<{ title: string }>()
</script>

<template>
  <header class="mb-8">
    <h1 class="text-3xl font-bold">{{ title }}</h1>
    <p v-if="$slots.default" class="mt-2 text-measure text-mute"><slot /></p>
  </header>
</template>
