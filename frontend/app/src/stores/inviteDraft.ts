import { ref } from 'vue'
import { defineStore } from 'pinia'

/** The invite code as typed so far. It outlives the sign-in form, so reading the privacy policy does not lose it. */
export const useInviteDraftStore = defineStore('inviteDraft', () => ({ input: ref('') }))
