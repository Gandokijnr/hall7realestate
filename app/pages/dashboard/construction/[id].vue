<script setup lang="ts">
definePageMeta({ middleware:'workspace',layout:'workspace' })
const auth = useAuthStore()
const simpleDashboardRoles = ['project_officer','admin_officer','super_admin']
const canViewDetailedWorkspace = ['coo','director','ia'].includes(auth.role)

if (simpleDashboardRoles.includes(auth.role)) {
  await navigateTo('/dashboard/construction',{ replace:true })
} else if (!canViewDetailedWorkspace) {
  throw createError({ statusCode:403 })
}
</script>

<template>
  <ConstructionRecordWorkspace v-if="canViewDetailedWorkspace" />
</template>
