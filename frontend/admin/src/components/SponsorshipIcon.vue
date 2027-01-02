<script setup lang="ts">
withDefaults(defineProps<{ size?: number; strokeWidth?: number }>(), {
  size: 24,
  strokeWidth: 1.5,
})
</script>

<!-- Same attributes as the Lucide icons; color comes from the surrounding text. A stem's cut face: bark and annual rings. -->
<template>
  <svg
    xmlns="http://www.w3.org/2000/svg"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="strokeWidth"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <path
      d="M22.04 12.88Q22.18 15.41 20.23 17.14Q19.16 19.95 16.38 20.97Q14.37 22.67 11.83 21.95Q8.76 22.26 6.46 20.22Q4.02 19.44 3.26 17.04Q1.25 14.58 1.75 11.46Q1.35 8.44 3.55 6.30Q4.63 4.10 7.20 3.68Q9.49 1.94 12.34 2.34Q14.89 1.57 16.91 3.14Q19.84 4.03 20.97 6.82Q22.96 9.57 22.04 12.88Z"
    />
    <circle cx="12" cy="12" r="6.9" />
    <circle cx="12" cy="12" r="4.2" />
    <circle cx="12" cy="12" r="1.6" />
  </svg>
</template>
