import { ref } from 'vue'
import type { AdminMeResponse, SessionStateResponse } from '@/api/contract'

import { request } from '@/api/client'

/**
 * The signed-in user, kept in memory only: the cookie decides, so every page load asks the server once.
 * `undefined` until the server has answered, `null` for a visitor without sign-in.
 */
export const user = ref<AdminMeResponse['user'] | null | undefined>(undefined)

/** The page that could not be opened because the server did not answer (no sign-in decision yet); App.vue shows a retry instead of it. */
export const connectionLost = ref<string | null>(null)

const me = () => request<AdminMeResponse>('GET', 'admin/me', undefined, { silent: true })

/** @returns false if there is no valid sign-in with access to the administration */
export async function loadUser(): Promise<boolean> {
  if (user.value) return true
  const session = await request<SessionStateResponse>('GET', 'session', undefined, { silent: true })
  if (!session.user) {
    // A sign-in that finished while this check was running stays.
    user.value ??= null
    return false
  }
  user.value = session.user
  return true
}

/** Redeems the invite code, then checks the role. Throws the ApiError of the failing step. */
export async function signIn(code: string) {
  await request('POST', 'session', { token: code }, { silent: true })
  user.value = (await me()).user
}

export async function signOut() {
  await request('DELETE', 'session', undefined, { silent: true })
  user.value = null
}
