import { setDevice } from '@/api/client'
import { loadInstallId } from '@/persistence/database'
import { loadDeviceLabel } from '@/utils/deviceLabel'

/** At the start: from now on every request says which installation it comes from. Never rejects; without storage no headers. */
export async function initDevice() {
  try {
    const [installId, label] = await Promise.all([loadInstallId(), loadDeviceLabel()])
    setDevice({ installId, label })
  } catch {
    // The headers are optional: the server then knows nothing about this device.
  }
}
