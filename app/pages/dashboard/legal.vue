<script setup lang="ts">
definePageMeta({ middleware:'workspace',layout:'workspace' })
const auth = useAuthStore()
if (auth.role !== 'legal_officer') throw createError({ statusCode:403 })
</script>

<template>
  <div class="grid gap-5">
    <header class="rounded-2xl bg-[#173d31] p-6 text-white">
      <p class="text-sm font-semibold uppercase tracking-wide text-[#deebe3]">Legal Department</p>
      <h1 class="mt-2">Legal dashboard</h1>
      <p class="mt-2 text-[#deebe3]">Internal memos are available here. More Legal tools will be added later.</p>
    </header>
    <section class="grid gap-3 rounded-xl border border-[#dce7e0] bg-white p-5" aria-labelledby="legal-tools-title">
      <h2 id="legal-tools-title">Available work</h2>
      <NuxtLink to="/dashboard/memos" class="flex min-h-16 items-center gap-3 rounded-lg border border-[#dce7e0] p-4 font-semibold text-[#20513d] hover:border-[#c79a24]">
        <UIcon name="i-lucide-messages-square" aria-hidden="true" />
        Internal memos
      </NuxtLink>
    </section>
  </div>
</template>
