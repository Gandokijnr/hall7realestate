<script setup lang="ts">
const value = defineModel<string>({ required: true })
const props = defineProps<{ savedType?: string | null; required?: boolean }>()
const types = ['National ID card', 'NIN slip', 'International passport', 'Driver’s licence', 'Permanent Voter’s Card (PVC)']
const legacyType = computed(() => props.savedType && !types.includes(props.savedType) ? props.savedType : '')
</script>

<template>
  <label>Identification type
    <select v-model="value" :required="required">
      <option value="">Choose an identification type</option>
      <option v-if="legacyType" :value="legacyType">{{ legacyType }} (saved type)</option>
      <option v-for="type in types" :key="type" :value="type">{{ type }}</option>
    </select>
  </label>
</template>
