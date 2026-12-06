<script setup lang="ts">
import { roleLabel, type RoleKey } from '~/utils/roles'
import type { MenuSection } from '~/utils/workspace-navigation'
import { companyName } from '~~/shared/branding'

const props = defineProps<{
  sections: MenuSection[]
  fullName: string
  role: RoleKey
  collapsed?: boolean
  dismissible?: boolean
  signingOut?: boolean
  error?: string
}>()
const emit = defineEmits<{ navigate: []; dismiss: []; signOut: [] }>()
const route = useRoute()
const initials = computed(() => props.fullName.trim().split(/\s+/).filter(Boolean)
  .slice(0, 2).map(name => name.charAt(0).toUpperCase()).join('') || 'H7')

function isActive(destination: string) {
  const [path, query] = destination.split('?')
  return route.path === path && (path !== '/interest' || (route.query.type === 'inspection') === !!query)
}
</script>

<template>
  <div class="workspace-rail" :class="{ 'rail-collapsed': collapsed }">
    <header class="rail-header">
      <NuxtLink to="/" class="rail-brand" :aria-label="companyName + ' home'" :title="collapsed ? companyName + ' home' : undefined" @click="emit('navigate')">
        <span class="rail-mark"><UIcon name="i-lucide-building-2" aria-hidden="true" /></span>
        <span class="rail-brand-text">{{ companyName }}</span>
      </NuxtLink>
      <button v-if="dismissible" class="rail-icon-button" type="button" aria-label="Close navigation" autofocus @click="emit('dismiss')">
        <UIcon name="i-lucide-x" aria-hidden="true" />
      </button>
    </header>

    <nav class="rail-navigation" aria-label="Workspace navigation">
      <section v-for="section in sections" :key="section.label" class="rail-group" :aria-label="section.label">
        <p class="rail-heading" aria-hidden="true">{{ section.label }}</p>
        <ul>
          <li v-for="item in section.items" :key="item.to">
            <NuxtLink :to="item.to" class="rail-link" :class="{ 'rail-active': isActive(item.to) }"
              :aria-label="item.label" :aria-current="isActive(item.to) ? 'page' : undefined"
              :title="collapsed ? item.label : undefined" @click="emit('navigate')">
              <UIcon :name="item.icon" aria-hidden="true" />
              <span class="rail-label">{{ item.label }}</span>
            </NuxtLink>
          </li>
        </ul>
      </section>
    </nav>

    <footer class="rail-footer">
      <NuxtLink to="/profile" class="rail-account" :class="{ 'rail-active': route.path === '/profile' }"
        aria-label="My profile" :aria-current="route.path === '/profile' ? 'page' : undefined"
        :title="collapsed ? 'My profile' : undefined" @click="emit('navigate')">
        <span class="rail-avatar" aria-hidden="true">{{ initials }}</span>
        <span class="rail-account-copy"><strong>{{ fullName || 'My profile' }}</strong><small>{{ roleLabel(role) }}</small></span>
        <UIcon class="rail-account-arrow" name="i-lucide-chevron-right" aria-hidden="true" />
      </NuxtLink>
      <button type="button" class="rail-link rail-sign-out" :disabled="signingOut" aria-label="Sign out"
        :title="collapsed ? 'Sign out' : undefined" @click="emit('signOut')">
        <UIcon name="i-lucide-log-out" aria-hidden="true" /><span class="rail-label">{{ signingOut ? 'Signing out…' : 'Sign out' }}</span>
      </button>
      <p v-if="error" class="rail-error" role="alert">{{ error }}</p>
    </footer>
  </div>
</template>

<style scoped>
.workspace-rail { display:flex; flex-direction:column; width:100%; min-height:100%; color:#f2f8f5; background:#102e26; }
.rail-header { display:flex; justify-content:space-between; align-items:center; gap:.5rem; padding:1.4rem 1.1rem 1.55rem; }
.rail-brand { display:flex; align-items:center; gap:.75rem; width:max-content; max-width:100%; font-weight:750; font-size:1.12rem; letter-spacing:-.025em; color:#fff; }
.rail-mark { display:grid; place-items:center; width:2.45rem; height:2.45rem; flex:0 0 auto; border-radius:.72rem; color:#123b2d; background:#bfe8ca; }
.rail-mark > span { width:1.25rem; height:1.25rem; }
.rail-brand-text { white-space:nowrap; }
.rail-navigation { display:grid; align-content:start; flex:1; gap:1.35rem; overflow:auto; padding:.2rem .75rem 1.25rem; }
.rail-group ul { display:grid; gap:.28rem; }
.rail-heading { color:#a6c1b5; font-weight:650; font-size:.72rem; padding:0 .75rem .45rem; }
.rail-link { position:relative; display:flex; align-items:center; width:100%; min-height:2.7rem; padding:.5rem .7rem; gap:.65rem; border:1px solid transparent; border-radius:.59rem; text-align:left; color:#e4efe9; font-size:.875rem; font-weight:550; }
.rail-link > span:first-child, .rail-icon-button > span { width:1.125rem; height:1.125rem; flex:none; color:#a7c8ba; }
.rail-link:hover, .rail-account:hover, .rail-icon-button:hover { background:#214638; color:#fff; }
.rail-link.rail-active, .rail-account.rail-active { border-color:#436b58; background:#285242; color:#fff; font-weight:720; }
.rail-link.rail-active > span:first-child { color:#ceefd5; }
.rail-footer { display:grid; gap:.35rem; border-top:1px solid #345448; padding:.85rem .75rem .8rem; }
.rail-account { display:flex; align-items:center; gap:.6rem; min-height:3.1rem; padding:.4rem .55rem; border:1px solid transparent; border-radius:.62rem; color:#fcfffd; }
.rail-avatar { display:grid; place-items:center; width:2rem; height:2rem; flex:none; border-radius:.55rem; background:#c7e5d1; color:#1a4938; font-size:.71rem; font-weight:800; }
.rail-account-copy { flex:1; min-width:0; }
.rail-account-copy :is(strong,small) { display:block; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
.rail-account-copy strong { font-size:.83rem; }
.rail-account-copy small { color:#b2ccbe; font-size:.71rem; }
.rail-account-arrow { width:.875rem; height:.875rem; flex:none; color:#b2ccbe; }
.rail-sign-out { color:#bfd4ca; cursor:pointer; }
.rail-sign-out:disabled { opacity:.65; cursor:wait; }
.rail-icon-button { display:grid; place-items:center; min-width:2.5rem; min-height:2.5rem; border-radius:.55rem; cursor:pointer; }
.rail-error { color:#ffd4cc; font-size:.78rem; overflow-wrap:anywhere; }
.workspace-rail a:hover { text-decoration:none; }
.workspace-rail :is(a,button):focus-visible { outline:2px solid #c1f3cc; outline-offset:2px; }
.rail-collapsed :is(.rail-brand-text,.rail-heading,.rail-label,.rail-account-copy,.rail-account-arrow) { display:none; }
.rail-collapsed .rail-header { justify-content:center; padding-inline:.35rem; }
.rail-collapsed :is(.rail-footer,.rail-navigation) { padding-inline:.64rem; }
.rail-collapsed .rail-group + .rail-group { border-top:1px solid #345448; padding-top:.75rem; }
.rail-collapsed .rail-navigation { gap:.75rem; }
.rail-collapsed :is(.rail-link,.rail-account) { justify-content:center; padding-inline:0; }
</style>
