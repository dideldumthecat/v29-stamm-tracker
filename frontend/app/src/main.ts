import './assets/main.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'
import { useToast } from './composables/useToast'
import { useTimberItemStore } from './stores/timberItems'
import { requestStoragePersistence } from './composables/useStoragePersistence'
import { startAutoRefresh } from './composables/useAutoRefresh'
import { initDevice } from './api/device'
import { captureErrors, initInstallId, recordBuildChange } from './diagnostics/record'
import { reportWithoutBuffer, startDiagnosticsSending } from './diagnostics/send'
import { recordStartup } from './diagnostics/startup'

// iOS Safari applies :active on touch only when a touch listener exists.
document.addEventListener('touchstart', () => {}, { passive: true })

const app = createApp(App)
app.use(createPinia())

captureErrors(app)

// The install id first, so that every entry of this start carries it.
void initInstallId()
  .then(initDevice)
  .then(() => {
    const isUpdated = recordBuildChange()
    const storagePersisted = requestStoragePersistence()

    // The router runs its first navigation on install, and its guards need the stored state.
    const store = useTimberItemStore()
    store.load().then(
      () => {
        app.use(router)
        app.mount('#app')
        if (isUpdated) {
          useToast().show({ before: 'App aktualisiert' })
        }
        startAutoRefresh()
        startDiagnosticsSending()
        // What the start found, read now: the answer about persistent storage may come after the first entries.
        const found = {
          localData: store.snapshot.timber_items.length > 0 || store.events.length > 0,
          pendingEntries: store.pendingCount,
          pendingPhotos: store.photos.length,
        }
        void storagePersisted.then((persisted) =>
          recordStartup({ ...found, storagePersisted: persisted }),
        )
      },
      (error) => {
        // Without device storage nothing recorded would survive: better not to start at all.
        document.getElementById('app')!.textContent =
          'Gerätespeicher nicht verfügbar – die App kann nicht starten. Privates Fenster? Dann bitte normal öffnen.'
        // The buffer lives in the same storage, so this one goes out directly.
        void reportWithoutBuffer('storage_unavailable', 'App cannot start without device storage', {
          error_name: error instanceof Error ? error.name : undefined,
        })
        throw error
      },
    )
  })
