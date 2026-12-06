import { computed } from 'vue'
import { useTimberItemStore } from '@/stores/timberItems'
import { overdueDays } from '@/utils/syncReminder'
import { useNow } from '@v29/shared/time'

/** Whole days since the oldest entry or photo that is only on this device, once that is over 24 hours; else null. */
export function useSyncReminder() {
  const store = useTimberItemStore()
  const now = useNow()
  return computed(() => overdueDays(store.pendingTimes, now.value.getTime()))
}
