<script setup lang="ts">
import ConstructionOverview from '~/components/ConstructionOverview.vue'
import ConstructionPaidProspects from '~/components/ConstructionPaidProspects.vue'

definePageMeta({ middleware:'workspace',layout:'workspace' })
const auth = useAuthStore()
const paidProspectRoles = ['project_officer','admin_officer','super_admin']
if (!['project_officer','admin_officer','super_admin','coo','director','ia'].includes(auth.role)) {
  throw createError({ statusCode:403 })
}
</script>

<template>
  <ConstructionPaidProspects v-if="paidProspectRoles.includes(auth.role)" />
  <ConstructionOverview v-else />
</template>
