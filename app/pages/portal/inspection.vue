<script setup lang="ts">
definePageMeta({ middleware:'workspace', layout:'workspace' })
if (useAuthStore().role !== 'customer') throw createError({ statusCode:403 })
</script>

<template><PropertyInterestForm portal /></template>
