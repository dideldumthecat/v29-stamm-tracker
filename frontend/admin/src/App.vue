<script setup lang="ts">
import { computed, ref, useTemplateRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AuthorCredit from '@v29/shared/AuthorCredit.vue'
import V29Logo from '@v29/shared/V29Logo.vue'

import { connectionLost, insightsPublic, signOut, user } from '@/auth'
import AdminMenu from '@/components/AdminMenu.vue'
import LoadFailure from '@/components/LoadFailure.vue'
import MobileMenu from '@/components/MobileMenu.vue'
import ScrollTopButton from '@/components/ScrollTopButton.vue'
import { navigation } from '@/navigation'
import { useSizeVariable } from '@/sizeVariable'

const route = useRoute()
const router = useRouter()
const error = ref(false)

// The header is sticky, except in a short window (`short`, main.css), where the button back to the top appears once it is gone. It may wrap
// (error message), so its real height feeds `scroll-padding-top` (main.css): focused elements and anchors then never land under it.
const header = useTemplateRef<HTMLElement>('header')
useSizeVariable(header, '--header-height', 'height')
// The footer height is for pages that must leave room for it at the end (the photo card of the detail view)
const footer = useTemplateRef<HTMLElement>('footer')
useSizeVariable(footer, '--footer-height', 'height')

// Only a definite "no sign-in" counts: while the check runs, `user` is undefined and no header shows.
const isVisitor = computed(
  () =>
    (route.meta.public === true || route.name === 'login' || insightsPublic.value) &&
    user.value === null,
)
// Who gets the navigation to the read-only pages: everybody signed in, and visitors if those pages are open.
const canRead = computed(() => !!user.value || insightsPublic.value)

const retry = () => router.replace(connectionLost.value ?? { name: 'dashboard' })

async function onSignOut() {
  error.value = false
  try {
    await signOut()
  } catch {
    error.value = true
    return
  }
  await router.push({ name: 'login' })
}
</script>

<template>
  <!-- A page that scrolls sideways (marked data-wide, the stem list) makes the page as wide as its content. Header and footer stay as wide as the
       window (100cqw, main.css) and stick to its left edge, so they stay put meanwhile. -->
  <div class="flex min-h-dvh flex-col has-data-wide:w-max">
    <!-- The global focus ring is ink: on the black header it would vanish -->
    <header
      v-if="(user && route.name !== 'login') || isVisitor"
      ref="header"
      data-app-header
      class="sticky left-0 z-50 w-[100cqw] bg-ink text-paper not-short:top-0 **:focus-visible:outline-paper"
    >
      <div class="page-column flex min-h-[72px] flex-wrap items-center gap-x-4 gap-y-2 py-3">
        <!-- Logo, title and name lead to the dashboard; the name of the link says where it goes, starting with the visible title -->
        <RouterLink
          :to="{ name: 'dashboard' }"
          :aria-label="canRead ? 'V29 Stamm-Tracker – Dashboard' : 'V29 Stamm-Tracker'"
          class="mr-auto flex items-center gap-3 rounded-lg"
        >
          <!-- 42 = heading line (24) + gap (2) + name line (16), as in the app header -->
          <V29Logo :height="42" />
          <div class="flex flex-col gap-0.5">
            <div class="text-label leading-6 font-bold">
              <span class="sr-only">V29 </span>Stamm-Tracker
            </div>
            <!-- paper at 85 % on ink is about #dadada, contrast ≈ 14:1 -->
            <div v-if="user" class="text-xs text-paper/85">{{ user.name }}</div>
          </div>
        </RouterLink>
        <nav v-if="canRead" aria-label="Hauptnavigation" class="flex flex-wrap gap-1 max-lg:hidden">
          <RouterLink
            v-for="item in navigation"
            :key="item.label"
            :to="item.to"
            class="flex min-h-11 items-center rounded-lg px-3.5 aria-[current=page]:bg-paper aria-[current=page]:text-ink"
          >
            {{ item.label }}
          </RouterLink>
        </nav>
        <p v-if="user && error" class="text-sm font-semibold max-lg:order-last" role="alert">
          Abmelden fehlgeschlagen.
        </p>
        <!-- Pulled out by the padding of the 44 px gear so that the icon ends at the column edge -->
        <div class="-mr-2.5 max-lg:hidden">
          <AdminMenu @sign-out="onSignOut" />
        </div>
        <MobileMenu :can-read="canRead" @sign-out="onSignOut" />
      </div>
    </header>
    <div class="flex-1">
      <!-- The first check of the sign-in found no server: this stands in for the page until the retry gets through -->
      <LoadFailure v-if="connectionLost" :failure="0" @retry="retry" />
      <!-- The name as key: the two lists are one component, each starts fresh (own filters, own data) -->
      <RouterView v-else :key="String(route.name)" />
    </div>
    <footer ref="footer" class="sticky left-0 w-[100cqw]">
      <div
        class="page-column flex flex-wrap justify-center gap-x-2 gap-y-1 pb-8 text-caption text-mute max-lg:items-center"
      >
        <!-- Below `sm` the credit fills its own line, so the dot after it goes -->
        <AuthorCredit
          class="max-sm:basis-full max-sm:text-center max-lg:[&_a]:inline-flex max-lg:[&_a]:min-h-11 max-lg:[&_a]:items-center"
        />
        <span aria-hidden="true" class="max-sm:hidden">·</span>
        <RouterLink
          :to="{ name: 'imprint' }"
          class="underline max-lg:flex max-lg:min-h-11 max-lg:items-center"
          >Impressum</RouterLink
        >
        <span aria-hidden="true">·</span>
        <RouterLink
          :to="{ name: 'privacyPolicy' }"
          class="underline max-lg:flex max-lg:min-h-11 max-lg:items-center"
          >Datenschutzerklärung</RouterLink
        >
      </div>
    </footer>
    <ScrollTopButton />
  </div>
</template>
