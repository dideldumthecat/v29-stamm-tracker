<script setup lang="ts">
import PageHeader from '@/components/PageHeader.vue'
</script>

<template>
  <main class="page-column content-top pb-8">
    <PageHeader title="Seite nicht gefunden">Unter dieser Adresse gibt es keine Seite.</PageHeader>
    <RouterLink :to="{ name: 'dashboard' }" class="underline">Zum Dashboard</RouterLink>
  </main>
</template>
