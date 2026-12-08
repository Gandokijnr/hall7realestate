<script setup lang="ts">
const { canPrompt, installed, appleMobile, install } = useNuxtApp().$pwaInstall
const hidden = ref(false)
const failed = ref(false)

async function installApp() {
  try {
    await install()
  } catch {
    failed.value = true
  }
}
</script>

<template>
  <aside v-if="!hidden && !installed && (canPrompt || appleMobile || failed)" aria-label="Install Hall 7"
    class="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 ml-auto max-w-sm rounded-xl border border-line bg-white p-4 text-ink shadow-lg sm:left-auto">
    <div class="flex items-start justify-between gap-3">
      <div class="grid gap-2">
        <strong>Install Hall 7</strong>
        <button v-if="canPrompt" type="button" class="w-fit rounded-lg bg-brand px-4 py-2 font-semibold text-white" @click="installApp">Install app</button>
        <p v-else-if="appleMobile" class="text-sm">In Safari, tap Share, then Add to Home Screen.</p>
        <p v-else class="text-sm" role="status">Open your browser menu to install Hall 7.</p>
      </div>
      <button type="button" class="rounded-lg border border-line px-2 py-1 text-sm" @click="hidden = true">Dismiss</button>
    </div>
  </aside>
</template>
