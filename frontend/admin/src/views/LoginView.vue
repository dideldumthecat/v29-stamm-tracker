<script setup lang="ts">
import { ref, useTemplateRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { KeyRoundIcon, XIcon } from '@lucide/vue'
import { formatInviteInput, isInviteCode } from '@v29/shared/invite'

import { ApiError } from '@/api/client'
import { signIn } from '@/auth'

const route = useRoute()
const router = useRouter()

const code = ref('')
// Typed and pasted text alike: only letters and digits, capitals, a hyphen after every group of four.
watch(code, (text) => (code.value = formatInviteInput(text)))
const error = ref<string | null>(null)
const isBusy = ref(false)
const inputElement = useTemplateRef('inputElement')

function clear() {
  code.value = ''
  error.value = null
  inputElement.value?.focus()
}

// The server has the final word (it also maps look-alike characters); this only catches an unfinished code.
function messageFor(failure: unknown) {
  const status = failure instanceof ApiError ? failure.status : 0
  if (status === 401) return 'Code unbekannt oder gesperrt.'
  if (status === 403) return 'Dieser Code hat keinen Zugang zur Administration.'
  return 'Keine Verbindung zum Server.'
}

async function onSubmit() {
  if (!isInviteCode(code.value)) {
    error.value = 'Kein Einladungscode erkannt'
    return
  }
  error.value = null
  isBusy.value = true
  try {
    await signIn(code.value)
  } catch (failure) {
    error.value = messageFor(failure)
    return
  } finally {
    isBusy.value = false
  }
  // Only paths of this application, never another site or the capture app. The second check sees the path
  // with its dot segments resolved (/insights/.. is /).
  const inArea = (path: string) => /^\/(insights|admin)([/?#]|$)/.test(path)
  const redirect = route.query.redirect
  await router.push(
    typeof redirect === 'string' &&
      inArea(redirect) &&
      inArea(new URL(redirect, window.location.origin).pathname)
      ? redirect
      : { name: 'dashboard' },
  )
}
</script>

<template>
  <main class="page-column content-top pb-8">
    <div class="mx-auto flex max-w-sm flex-col items-center gap-4 text-center">
      <KeyRoundIcon :size="64" :stroke-width="1.5" aria-hidden="true" />
      <h1 class="text-display font-bold text-balance">Willkommen</h1>
      <p class="max-w-[32ch] leading-message text-balance text-mute">
        Anmeldung zur Administration mit dem Einladungscode von V29.
      </p>
      <form class="flex w-full flex-col gap-3" @submit.prevent="onSubmit">
        <label for="invite-code" class="font-bold">Einladungscode</label>
        <div class="relative">
          <input
            id="invite-code"
            ref="inputElement"
            v-model="code"
            type="text"
            autocomplete="off"
            autocapitalize="characters"
            autocorrect="off"
            maxlength="14"
            enterkeyhint="go"
            spellcheck="false"
            placeholder="K7QM-4XHT-9RDP"
            class="h-14 w-full rounded-lg border-2 bg-paper px-12 text-center text-xl font-semibold"
            :class="error ? 'border-alert' : 'border-ink'"
            :aria-invalid="error ? true : undefined"
            :aria-describedby="error ? 'invite-code-error' : undefined"
          />
          <button
            v-if="code && !isBusy"
            type="button"
            class="absolute top-1/2 right-0.5 flex size-11 -translate-y-1/2 items-center justify-center rounded-md text-ink"
            aria-label="Code löschen"
            @click="clear"
          >
            <XIcon :size="22" aria-hidden="true" />
          </button>
        </div>
        <p
          v-if="error"
          id="invite-code-error"
          class="text-sm leading-copy font-semibold text-alert"
          role="alert"
        >
          {{ error }}
        </p>
        <button
          type="submit"
          class="h-14 rounded-lg bg-ink text-lg font-bold text-paper disabled:bg-disabled"
          :disabled="isBusy"
        >
          {{ isBusy ? 'Anmelden …' : 'Anmelden' }}
        </button>
      </form>
    </div>
  </main>
</template>
