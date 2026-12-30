import { createRouter, createWebHistory, type RouterHistory } from 'vue-router'

import { setUnauthorizedHandler } from '@/api/client'
import { connectionLost, insightsPublic, loadUser, user } from '@/auth'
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

// History mode over two areas: the read-only pages below /insights, the settings below /admin.
// Apache serves insights/index.html for both (backend/public/.htaccess).
export function createAdminRouter(history: RouterHistory = createWebHistory('/')) {
  const router = createRouter({
    history,
    routes: [
      { path: '/insights/login', name: 'login', component: LoginView },
      {
        path: '/insights/imprint',
        name: 'imprint',
        component: ImprintView,
        meta: { public: true },
      },
      {
        path: '/insights/privacy-policy',
        name: 'privacyPolicy',
        component: PrivacyPolicyView,
        meta: { public: true },
      },
      { path: '/insights/', name: 'dashboard', component: DashboardView },
      { path: '/insights/activity', name: 'activity', component: ActivityView },
      { path: '/admin/attributes', name: 'attributes', component: AttributesView },
      { path: '/admin/users', name: 'users', component: UsersView },
      { path: '/admin/groups', name: 'groups', component: GroupsView },
      { path: '/insights/piles', name: 'piles', component: PileCardsView },
      { path: '/admin/pile-data', name: 'pileData', component: PilesView },
      // One view for both lists; the router decides which. Another name makes another instance (App.vue keys the view by it).
      {
        path: '/insights/stems',
        name: 'stems',
        component: TimberItemsView,
        props: { kind: 'stem' },
      },
      {
        path: '/insights/beams',
        name: 'beams',
        component: TimberItemsView,
        props: { kind: 'beam' },
      },
      // One view for both details; the path follows the kind of the tag (see `itemRoute`, and the guard below for a tag of the other kind)
      { path: '/insights/stems/:tag', name: 'stem', component: TimberItemView },
      { path: '/insights/beams/:tag', name: 'beam', component: TimberItemView },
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
    // Visitors get the read-only pages if the server opens them, never the settings. The path of the route decides, not the one typed.
    const open = insightsPublic.value && to.matched[0]?.path.startsWith('/insights/')
    if (!signedIn && !open) return toLogin(to.fullPath)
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
