<script setup lang="ts">
import { homeForRole } from '~/utils/roles'
import { workspaceNavigation } from '~/utils/workspace-navigation'

const auth = useAuthStore()
const supabase = useSupabase()
const route = useRoute()
const sections = computed(() => workspaceNavigation(auth.role))
const home = computed(() => homeForRole(auth.role))
const collapsed = useCookie<boolean>('erp-compact-navigation', { default: () => false, sameSite:'lax' })
const drawer = ref<HTMLDialogElement>()
const drawerOpen = ref(false)
const signingOut = ref(false)
const error = ref('')
const pageLabel = computed(() => {
  if (route.path === '/profile') return 'My profile'
  if (route.path.startsWith('/transactions/')) return 'Transaction'
  return sections.value.flatMap(group => group.items).find(item => item.to === route.path)?.label ?? 'Overview'
})

function openDrawer() {
  if (!drawer.value?.open) drawer.value?.showModal()
  drawerOpen.value = drawer.value?.open ?? false
}

function closeDrawer() {
  drawer.value?.close()
  drawerOpen.value = false
}

watch(() => route.fullPath, closeDrawer)
let wideScreen: MediaQueryList | undefined
function onScreenChange(event: MediaQueryListEvent) {
  if (event.matches) closeDrawer()
}
onMounted(() => {
  wideScreen = window.matchMedia('(min-width: 841px)')
  wideScreen.addEventListener('change', onScreenChange)
})
onBeforeUnmount(() => wideScreen?.removeEventListener('change', onScreenChange))

async function signOut() {
  if (signingOut.value) return
  signingOut.value = true
  error.value = ''
  try {
    await auth.logout(supabase)
    closeDrawer()
    await navigateTo('/login')
  } catch {
    error.value = 'Sign out failed. Please try again.'
  } finally {
    signingOut.value = false
  }
}
</script>

<template>
  <div class="workspace-shell" :class="{ 'workspace-compact': collapsed }">
    <a href="#workspace-content" class="workspace-skip">Skip to main content</a>
    <aside id="desktop-workspace-navigation" class="desktop-rail" aria-label="Sidebar">
      <WorkspaceSidebar :sections="sections" :full-name="auth.fullName" :role="auth.role"
        :collapsed="collapsed" :signing-out="signingOut" :error="error" @sign-out="signOut" />
    </aside>

    <dialog ref="drawer" id="mobile-workspace-navigation" class="workspace-drawer" aria-label="Workspace menu"
      @close="drawerOpen = false" @click.self="closeDrawer">
      <WorkspaceSidebar :sections="sections" :full-name="auth.fullName" :role="auth.role" dismissible
        :signing-out="signingOut" :error="error" @navigate="closeDrawer" @dismiss="closeDrawer" @sign-out="signOut" />
    </dialog>

    <div class="workspace-body">
      <header class="workspace-toolbar">
        <div class="workspace-toolbar-inner">
          <button type="button" class="workspace-control desktop-control"
            :aria-label="collapsed ? 'Expand sidebar' : 'Collapse sidebar'" :aria-expanded="!collapsed"
            :title="collapsed ? 'Expand sidebar' : 'Collapse sidebar'" aria-controls="desktop-workspace-navigation"
            @click="collapsed = !collapsed">
            <UIcon :name="collapsed ? 'i-lucide-panel-left-open' : 'i-lucide-panel-left-close'" aria-hidden="true" />
          </button>
          <button type="button" class="workspace-control mobile-control" aria-label="Open navigation"
            aria-controls="mobile-workspace-navigation" :aria-expanded="drawerOpen" @click="openDrawer">
            <UIcon name="i-lucide-menu" aria-hidden="true" />
          </button>
          <nav class="workspace-breadcrumb" aria-label="Breadcrumb">
            <NuxtLink v-if="route.path !== home" :to="home">{{ auth.isStaff ? 'Workspace' : 'My workspace' }}</NuxtLink>
            <UIcon v-if="route.path !== home" name="i-lucide-chevron-right" aria-hidden="true" />
            <span aria-current="page">{{ pageLabel }}</span>
          </nav>
        </div>
      </header>
      <main id="workspace-content" class="content workspace-content" tabindex="-1"><slot /></main>
    </div>
  </div>
</template>

<style scoped>
.workspace-shell { --rail-width:15.75rem; display:grid; grid-template-columns:var(--rail-width) minmax(0,1fr); min-height:100dvh; background:#f4f7f5; }
.workspace-compact { --rail-width:4.5rem; }
.desktop-rail { position:sticky; top:0; height:100dvh; align-self:start; display:flex; min-width:0; overflow:auto; }
.workspace-body { min-width:0; }
.workspace-toolbar { position:sticky; top:0; z-index:10; border-bottom:1px solid #dbe5df; background:#fff; }
.workspace-toolbar-inner { display:flex; align-items:center; gap:.9rem; min-height:4rem; max-width:96rem; margin:0 auto; padding:0 clamp(1rem,3vw,2.5rem); }
.workspace-control { display:grid; place-items:center; flex:none; width:2.4rem; height:2.4rem; border:1px solid #dbe5df; border-radius:.55rem; background:#fff; color:#245442; cursor:pointer; }
.workspace-control > span { width:1.15rem; height:1.15rem; }
.workspace-control:hover { background:#e8f1ec; border-color:#bdcfc4; }
.workspace-breadcrumb { display:flex; align-items:center; gap:.55rem; min-width:0; font-size:.86rem; }
.workspace-breadcrumb a { color:#496358; white-space:nowrap; }
.workspace-breadcrumb > span[aria-current] { min-width:0; overflow:hidden; color:#173b2e; font-weight:700; white-space:nowrap; text-overflow:ellipsis; }
.workspace-breadcrumb > span[aria-hidden] { width:.8rem; height:.8rem; flex:none; color:#6d8377; }
.workspace-content { align-content:start; padding:clamp(1.25rem,3vw,2.5rem) clamp(1rem,3vw,2.5rem) 3rem; max-width:96rem; margin:0 auto; scroll-margin-top:4rem; }
.workspace-content :deep(h1) { font-size:clamp(1.85rem,3vw,2.75rem); letter-spacing:-.035em; }
.workspace-content :deep(h2) { font-size:clamp(1.2rem,2vw,1.45rem); letter-spacing:-.015em; }
.workspace-content :deep(.panel) { border-color:#dce7e0; border-radius:.85rem; }
.workspace-skip { position:fixed; z-index:30; left:.75rem; top:.75rem; transform:translateY(-200%); padding:.55rem .8rem; border-radius:.4rem; background:#fff; color:#133d2e; }
.workspace-skip:focus { transform:none; }
.mobile-control { display:none; }
.workspace-drawer { position:fixed; inset:0 auto 0 0; padding:0; margin:0; border:0; width:min(20rem,calc(100vw - 2rem)); height:100dvh; max-height:none; max-width:none; background:#102e26; overflow:auto; }
.workspace-drawer::backdrop { background:#152f25a3; }
:global(body:has(.workspace-drawer[open])) { overflow:hidden; }

@media (max-width:840px) {
  .workspace-shell { grid-template-columns:minmax(0,1fr); }
  .desktop-rail, .desktop-control { display:none; }
  .mobile-control { display:grid; }
  .workspace-toolbar-inner { min-height:3.7rem; }
}
</style>
