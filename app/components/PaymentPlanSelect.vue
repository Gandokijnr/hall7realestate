<script setup lang="ts">
const plan = defineModel<string>({ required: true })
const props = defineProps<{ savedPlan?: string | null }>()

const plans = ['Outright payment', '3 months', '6 months', '12 months', '18 months']
const legacyPlan = computed(() => props.savedPlan && !plans.includes(props.savedPlan) ? props.savedPlan : '')
</script>

<template>
  <label>Payment plan
    <select v-model="plan">
      <option value="">Choose a payment plan</option>
      <option v-if="legacyPlan" :value="legacyPlan">{{ legacyPlan }} (saved plan)</option>
      <option v-for="option in plans" :key="option" :value="option">{{ option }}</option>
    </select>
  </label>
</template>
