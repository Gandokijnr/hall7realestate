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
const linkStyle = 'relative flex min-h-11 w-full items-center gap-2.5 rounded-lg border border-transparent px-3 py-2 text-left text-sm font-medium group-data-[collapsed=true]/rail:justify-center group-data-[collapsed=true]/rail:px-0'
const activeStyle = 'aria-[current=page]:border-[#436b58] aria-[current=page]:bg-[#285242] aria-[current=page]:font-bold aria-[current=page]:text-white'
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
  <div class="group/rail flex min-h-full w-full flex-col bg-[#102e26] text-[#f2f8f5]
    [&_a:hover]:no-underline [&_:is(a,button):focus-visible]:outline-2 [&_:is(a,button):focus-visible]:outline-offset-2 [&_:is(a,button):focus-visible]:outline-[#c1f3cc]"
    :data-collapsed="collapsed ? 'true' : undefined">
    <header class="flex items-center justify-between gap-2 px-4 pt-5 pb-6 group-data-[collapsed=true]/rail:justify-center group-data-[collapsed=true]/rail:px-1.5">
      <NuxtLink to="/" class="flex w-max max-w-full items-center gap-3 text-lg font-bold tracking-tight text-white" :aria-label="companyName + ' home'" :title="collapsed ? companyName + ' home' : undefined" @click="emit('navigate')">
        <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-[#bfe8ca] text-[#123b2d] [&>span]:size-5"><UIcon name="i-lucide-building-2" aria-hidden="true" /></span>
        <span class="whitespace-nowrap group-data-[collapsed=true]/rail:hidden">{{ companyName }}</span>
      </NuxtLink>
      <button v-if="dismissible" class="grid size-10 cursor-pointer place-items-center rounded-lg hover:bg-[#214638] [&>span]:size-[1.125rem] [&>span]:text-[#a7c8ba]" type="button" aria-label="Close navigation" autofocus @click="emit('dismiss')">
        <UIcon name="i-lucide-x" aria-hidden="true" />
      </button>
    </header>

    <nav class="grid flex-1 content-start gap-5 overflow-auto px-3 pt-1 pb-5 group-data-[collapsed=true]/rail:gap-3 group-data-[collapsed=true]/rail:px-2.5" aria-label="Workspace navigation">
      <section v-for="section in sections" :key="section.label" class="group-data-[collapsed=true]/rail:[&:not(:first-child)]:border-t group-data-[collapsed=true]/rail:[&:not(:first-child)]:border-[#345448] group-data-[collapsed=true]/rail:[&:not(:first-child)]:pt-3" :aria-label="section.label">
        <p class="px-3 pb-2 text-xs font-semibold text-[#a6c1b5] group-data-[collapsed=true]/rail:hidden" aria-hidden="true">{{ section.label }}</p>
        <ul class="grid gap-1">
          <li v-for="item in section.items" :key="item.to">
            <NuxtLink :to="item.to" :class="[linkStyle, activeStyle]"
              class="text-[#e4efe9] hover:bg-[#214638] hover:text-white [&>span:first-child]:size-[1.125rem] [&>span:first-child]:shrink-0 [&>span:first-child]:text-[#a7c8ba] aria-[current=page]:[&>span:first-child]:text-[#ceefd5]"
              :aria-label="item.label" :aria-current="isActive(item.to) ? 'page' : undefined"
              :title="collapsed ? item.label : undefined" @click="emit('navigate')">
              <UIcon :name="item.icon" aria-hidden="true" />
              <span class="group-data-[collapsed=true]/rail:hidden">{{ item.label }}</span>
            </NuxtLink>
          </li>
        </ul>
      </section>
    </nav>

    <footer class="grid gap-1.5 border-t border-[#345448] px-3 py-3.5 group-data-[collapsed=true]/rail:px-2.5">
      <NuxtLink to="/profile" :class="activeStyle"
        class="flex min-h-12 items-center gap-2.5 rounded-lg border border-transparent px-2 py-1.5 text-[#fcfffd] hover:bg-[#214638] hover:text-white group-data-[collapsed=true]/rail:justify-center group-data-[collapsed=true]/rail:px-0"
        aria-label="My profile" :aria-current="route.path === '/profile' ? 'page' : undefined"
        :title="collapsed ? 'My profile' : undefined" @click="emit('navigate')">
        <span class="grid size-8 shrink-0 place-items-center rounded-lg bg-[#c7e5d1] text-xs font-extrabold text-[#1a4938]" aria-hidden="true">{{ initials }}</span>
        <span class="min-w-0 flex-1 group-data-[collapsed=true]/rail:hidden [&>*]:block [&>*]:truncate [&>small]:text-xs [&>small]:text-[#b2ccbe] [&>strong]:text-sm"><strong>{{ fullName || 'My profile' }}</strong><small>{{ roleLabel(role) }}</small></span>
        <UIcon class="size-3.5 shrink-0 text-[#b2ccbe] group-data-[collapsed=true]/rail:hidden" name="i-lucide-chevron-right" aria-hidden="true" />
      </NuxtLink>
      <button type="button" :class="linkStyle" class="cursor-pointer text-[#bfd4ca] hover:bg-[#214638] hover:text-white disabled:cursor-wait disabled:opacity-65 [&>span:first-child]:size-[1.125rem] [&>span:first-child]:shrink-0 [&>span:first-child]:text-[#a7c8ba]" :disabled="signingOut" aria-label="Sign out"
        :title="collapsed ? 'Sign out' : undefined" @click="emit('signOut')">
        <UIcon name="i-lucide-log-out" aria-hidden="true" /><span class="group-data-[collapsed=true]/rail:hidden">{{ signingOut ? 'Signing out…' : 'Sign out' }}</span>
      </button>
      <p v-if="error" class="text-xs wrap-anywhere text-[#ffd4cc]" role="alert">{{ error }}</p>
    </footer>
  </div>
</template>
