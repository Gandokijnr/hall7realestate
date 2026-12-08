<template>
  <UApp>
    <NuxtRouteAnnouncer />
    <NuxtLayout><NuxtPage /></NuxtLayout>
    <ClientOnly><AppInstallPrompt /></ClientOnly>
  </UApp>
</template>
