<script setup lang="ts">
definePageMeta({ middleware: 'workspace', layout: 'workspace', key: route => route.path })
const auth = useAuthStore()
const route = useRoute()
const sections: Record<string, { name: string; roles: string[] }> = {
  'marketing-sales': { name: 'Marketing and Sales', roles: ['ia', 'hod', 'super_admin'] },
  administration: { name: 'Administration', roles: ['admin_officer'] },
  finance: { name: 'Finance', roles: ['finance_officer'] },
  legal: { name: 'Legal', roles: ['legal_officer'] },
  management: { name: 'Management', roles: ['director', 'coo'] },
  construction: { name: 'Construction tracking', roles: ['project_officer', 'admin_officer', 'coo', 'director', 'ia', 'super_admin'] },
}
const section = sections[String(route.params.section)]
if (!section) throw createError({ statusCode: 404 })
if (!section.roles.includes(auth.role)) throw createError({ statusCode: 403 })
</script>

<template><SalesOverview :title="section!.name" /></template>
