<script setup lang="ts">
definePageMeta({ middleware:'workspace',layout:'workspace' })
const auth = useAuthStore()
const client = useSupabase()
const request = useErpApi()
const form = reactive({ first_name:auth.profile?.first_name ?? '',last_name:auth.profile?.last_name ?? '',phone:auth.profile?.phone ?? '' })
const message = ref('')
const busy = ref(false)
async function save() {
  if (busy.value) return
  busy.value = true
  try {
    await request('/api/profile',{ method:'PUT',body:form })
    await auth.loadProfile(client)
    message.value = 'Contact details saved.'
  } catch {
    message.value = 'Your profile could not be updated.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <h1>My profile</h1>
  <form class="panel stack" @submit.prevent="save">
    <p>{{ auth.profile?.email }}</p>
    <label>First name <input v-model="form.first_name" maxlength="80" autocomplete="given-name" required></label>
    <label>Last name <input v-model="form.last_name" maxlength="80" autocomplete="family-name" required></label>
    <label>Phone number <input v-model="form.phone" maxlength="25" autocomplete="tel" type="tel" required></label>
    <p v-if="message" role="status">{{ message }}</p>
    <div><button class="button" :disabled="busy">Save contact details</button></div>
  </form>
</template>
