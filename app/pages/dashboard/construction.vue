<script setup lang="ts">
import ConstructionPaidProspects from '~/components/ConstructionPaidProspects.vue'

definePageMeta({ middleware:'workspace',layout:'workspace' })
const auth = useAuthStore()
if (!auth.isStaff) {
  throw createError({ statusCode:403 })
}
</script>

<template>
  <ConstructionPaidProspects />
</template>
