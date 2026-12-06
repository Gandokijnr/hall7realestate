<script setup lang="ts">
import { companyName } from '~~/shared/branding'
</script>

<template>
  <div class="public-site">
    <header class="public-header site-header">
      <NuxtLink to="/" class="brand">{{ companyName }}</NuxtLink>
      <nav aria-label="Account" class="actions">
        <NuxtLink to="/login">Sign in</NuxtLink>
        <NuxtLink to="/register" class="site-register">Register</NuxtLink>
      </nav>
    </header>
    <slot />
  </div>
</template>

<style scoped>
.site-header {
  position: sticky;
  top: 0;
  z-index: 20;
  gap: .75rem;
  background: #142820;
  border-color: #ffffff30;
  color: #fff;
}
.site-header a { color: inherit; }
.site-header nav { gap: .75rem; }
.site-register {
  padding: .5rem .9rem;
  border: 1px solid #ffffff80;
  border-radius: .35rem;
}
.site-header a:focus-visible { outline: 2px solid currentColor; outline-offset: 4px; }
</style>
