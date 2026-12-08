<script setup lang="ts">
import { companyName } from '~~/shared/branding'
</script>

<template>
  <div class="min-h-dvh">
    <header class="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-white/20 bg-[#142820] px-[max(5vw,1rem)] py-4 text-white [&_a]:text-inherit [&_a]:focus-visible:outline-2 [&_a]:focus-visible:outline-offset-4">
      <NuxtLink to="/" class="text-lg font-bold">{{ companyName }}</NuxtLink>
      <nav aria-label="Account" class="flex flex-wrap items-center gap-3">
        <NuxtLink to="/login">Sign in</NuxtLink>
        <NuxtLink to="/register" class="rounded-md border border-white/50 px-3.5 py-2">Register</NuxtLink>
      </nav>
    </header>
    <slot />
  </div>
</template>
