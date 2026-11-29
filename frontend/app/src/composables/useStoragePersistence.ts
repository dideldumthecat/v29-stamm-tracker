import { readonly, ref } from 'vue'

// true = browser won't evict our IndexedDB under storage pressure; null = unknown (API missing or failed).
const isPersisted = ref<boolean | null>(null)

// Unsynced events live only in IndexedDB, so ask once per start to keep them from being evicted.
// A refusal is not an error: the app works the same, the help page just shows the status. Resolves to the status too.
export async function requestStoragePersistence() {
  const storage = navigator.storage
  if (!storage?.persisted || !storage.persist) return isPersisted.value
  try {
    isPersisted.value = (await storage.persisted()) || (await storage.persist())
  } catch {
    isPersisted.value = null
  }
  return isPersisted.value
}

export function useStoragePersistence() {
  return { isPersisted: readonly(isPersisted) }
}
