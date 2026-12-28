import { createRouter, createWebHistory, type RouterHistory } from 'vue-router'

import { setUnauthorizedHandler } from '@/api/client'
import { connectionLost, loadUser, user } from '@/auth'
import { itemRoute, normalizeTag } from '@/detail'
import ActivityView from '@/views/ActivityView.vue'
import AttributesView from '@/views/AttributesView.vue'
import DashboardView from '@/views/DashboardView.vue'
import PrivacyPolicyView from '@/views/PrivacyPolicyView.vue'
import GroupsView from '@/views/GroupsView.vue'
import ImprintView from '@/views/ImprintView.vue'
import LoginView from '@/views/LoginView.vue'
import NotFoundView from '@/views/NotFoundView.vue'
import PileCardsView from '@/views/PileCardsView.vue'
import PilesView from '@/views/PilesView.vue'
import TimberItemsView from '@/views/TimberItemsView.vue'
import TimberItemView from '@/views/TimberItemView.vue'
import UsersView from '@/views/UsersView.vue'

// History mode below /admin/; Apache serves admin/index.html for every path there (backend/public/.htaccess).
export function createAdminRouter(history: RouterHistory = createWebHistory('/admin/')) {
  const router = createRouter({
    history,
    routes: [
      { path: '/login', name: 'login', component: LoginView },
      { path: '/imprint', name: 'imprint', component: ImprintView, meta: { public: true } },
      {
        path: '/privacy-policy',
        name: 'privacyPolicy',
        component: PrivacyPolicyView,
        meta: { public: true },
      },
      { path: '/', name: 'dashboard', component: DashboardView },
      { path: '/activity', name: 'activity', component: ActivityView },
      { path: '/attributes', name: 'attributes', component: AttributesView },
      { path: '/users', name: 'users', component: UsersView },
      { path: '/groups', name: 'groups', component: GroupsView },
      { path: '/piles', name: 'piles', component: PileCardsView },
      { path: '/pile-data', name: 'pileData', component: PilesView },
      // One view for both lists; the router decides which. Another name makes another instance (App.vue keys the view by it).
      { path: '/stems', name: 'stems', component: TimberItemsView, props: { kind: 'stem' } },
      { path: '/beams', name: 'beams', component: TimberItemsView, props: { kind: 'beam' } },
      // One view for both details; the path follows the kind of the tag (see `itemRoute`, and the guard below for a tag of the other kind)
      { path: '/stems/:tag', name: 'stem', component: TimberItemView },
      { path: '/beams/:tag', name: 'beam', component: TimberItemView },
      { path: '/:pathMatch(.*)*', component: NotFoundView, meta: { public: true } },
    ],
  })

  const toLogin = (redirect: string) => ({ name: 'login', query: { redirect } })

  router.beforeEach(async (to) => {
    if (to.name === 'login') {
      // Opened directly, nothing is known about the sign-in yet; the answer only decides whether the header appears.
      if (user.value === undefined) loadUser().catch(() => {})
      return true
    }
    // Public pages open at once. The sign-in check runs alongside: it only decides whether the header appears.
    if (to.meta.public) {
      connectionLost.value = null
      loadUser().catch(() => {})
      return true
    }
    // Without a connection there is no answer about the sign-in: stay where we are, App.vue offers a retry (`router.replace(connectionLost)`).
    let signedIn: boolean
    try {
      signedIn = await loadUser()
    } catch {
      connectionLost.value = to.fullPath
      return false
    }
    connectionLost.value = null
    if (!signedIn) return toLogin(to.fullPath)
    // A tag on the path of the other kind (/beams/104, /stems/104-A) goes to the right one. A guard redirect keeps the way the navigation was made
    // (push stays push, a pasted link replaces its entry): the wrong path never lands in the history, and no entry is added or replaced beyond that.
    const tag =
      to.name === 'stem' || to.name === 'beam' ? normalizeTag(String(to.params.tag)) : null
    if (tag && itemRoute(tag).name !== to.name) {
      return { ...itemRoute(tag), query: to.query, hash: to.hash }
    }
    return true
  })

  setUnauthorizedHandler(() => {
    user.value = null
    void router.push(toLogin(router.currentRoute.value.fullPath))
  })

  return router
}
