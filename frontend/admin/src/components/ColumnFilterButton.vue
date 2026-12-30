<script setup lang="ts">
import ColumnFilterContent from '@/components/ColumnFilterContent.vue'
import FilterButton from '@/components/FilterButton.vue'
import type { ColumnFilter } from '@/listFilters'
import type { Column, Row } from '@/stemlist'

/** The filter button of one column of a list of stems or beams, with its filter (`ColumnFilterContent`) in the pop-up. */
defineProps<{ column: Column; filter: ColumnFilter | null; rows: Row[] }>()
const emit = defineEmits<{ change: [filter: ColumnFilter | null, replace: boolean] }>()
const open = defineModel<boolean>('open', { default: false })
</script>

<template>
  <FilterButton
    :id="column.id"
    v-model:open="open"
    :name="column.label"
    :active="!!filter"
    :count="filter?.kind === 'pick' ? filter.picks.length : undefined"
  >
    <ColumnFilterContent
      :column="column"
      :filter="filter"
      :rows="rows"
      @change="(next, replace) => emit('change', next, replace)"
    />
  </FilterButton>
</template>
