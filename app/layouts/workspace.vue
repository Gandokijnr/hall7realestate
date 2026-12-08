<script setup lang="ts">
import { homeForRole } from '~/utils/roles'
import { workspaceNavigation } from '~/utils/workspace-navigation'

const toolbarButton = 'size-10 shrink-0 cursor-pointer place-items-center rounded-lg border border-[#dbe5df] bg-white text-[#245442] hover:border-[#bdcfc4] hover:bg-[#e8f1ec] [&>span]:size-[1.15rem]'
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
  <div class="grid min-h-dvh grid-cols-[minmax(0,1fr)] bg-[#f4f7f5] min-[841px]:grid-cols-[var(--rail-width)_minmax(0,1fr)]"
    :class="collapsed ? '[--rail-width:4.5rem]' : '[--rail-width:15.75rem]'">
    <a href="#workspace-content" class="fixed start-3 top-3 z-30 -translate-y-[200%] rounded-md bg-white px-3 py-2 text-[#133d2e] focus:translate-y-0">Skip to main content</a>
    <aside id="desktop-workspace-navigation" class="sticky top-0 hidden h-dvh min-w-0 self-start overflow-auto min-[841px]:flex" aria-label="Sidebar">
      <WorkspaceSidebar :sections="sections" :full-name="auth.fullName" :role="auth.role"
        :collapsed="collapsed" :signing-out="signingOut" :error="error" @sign-out="signOut" />
    </aside>

    <dialog ref="drawer" id="mobile-workspace-navigation" class="fixed inset-y-0 start-0 end-auto m-0 h-dvh max-h-none w-[min(20rem,calc(100vw-2rem))] max-w-none overflow-auto border-0 bg-[#102e26] p-0 backdrop:bg-[#152f25a3]" aria-label="Workspace menu"
      @close="drawerOpen = false" @click.self="closeDrawer">
      <WorkspaceSidebar :sections="sections" :full-name="auth.fullName" :role="auth.role" dismissible
        :signing-out="signingOut" :error="error" @navigate="closeDrawer" @dismiss="closeDrawer" @sign-out="signOut" />
    </dialog>

    <div class="min-w-0">
      <header class="sticky top-0 z-10 border-b border-[#dbe5df] bg-white">
        <div class="mx-auto flex min-h-[3.7rem] max-w-[96rem] items-center gap-3.5 px-[clamp(1rem,3vw,2.5rem)] min-[841px]:min-h-16">
          <button type="button" :class="toolbarButton" class="hidden min-[841px]:grid"
            :aria-label="collapsed ? 'Expand sidebar' : 'Collapse sidebar'" :aria-expanded="!collapsed"
            :title="collapsed ? 'Expand sidebar' : 'Collapse sidebar'" aria-controls="desktop-workspace-navigation"
            @click="collapsed = !collapsed">
            <UIcon :name="collapsed ? 'i-lucide-panel-left-open' : 'i-lucide-panel-left-close'" aria-hidden="true" />
          </button>
          <button type="button" :class="toolbarButton" class="grid min-[841px]:hidden" aria-label="Open navigation"
            aria-controls="mobile-workspace-navigation" :aria-expanded="drawerOpen" @click="openDrawer">
            <UIcon name="i-lucide-menu" aria-hidden="true" />
          </button>
          <nav class="flex min-w-0 items-center gap-2 text-sm" aria-label="Breadcrumb">
            <NuxtLink v-if="route.path !== home" :to="home" class="whitespace-nowrap text-[#496358]">{{ auth.isStaff ? 'Workspace' : 'My workspace' }}</NuxtLink>
            <UIcon v-if="route.path !== home" name="i-lucide-chevron-right" class="size-3.5 shrink-0 text-[#6d8377]" aria-hidden="true" />
            <span aria-current="page" class="min-w-0 truncate font-bold text-[#173b2e]">{{ pageLabel }}</span>
          </nav>
        </div>
      </header>
      <main id="workspace-content" class="mx-auto grid max-w-[96rem] scroll-mt-16 content-start gap-5 px-[clamp(1rem,3vw,2.5rem)] pt-[clamp(1.25rem,3vw,2.5rem)] pb-12 [&_h1]:text-[clamp(1.85rem,3vw,2.75rem)] [&_h1]:tracking-[-.035em] [&_h2]:text-[clamp(1.2rem,2vw,1.45rem)] [&_h2]:tracking-[-.015em] [&_.panel]:rounded-[.85rem] [&_.panel]:border-[#dce7e0]" tabindex="-1"><slot /></main>
    </div>
  </div>
</template>
