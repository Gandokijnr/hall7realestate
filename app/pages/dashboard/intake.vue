<script setup lang="ts">
definePageMeta({ middleware: 'workspace', layout: 'workspace' })
if (!['ia','hod','admin_officer','director','coo','super_admin'].includes(useAuthStore().role)) throw createError({ statusCode:403 })
</script>

<template><IntakeQueue /></template>
