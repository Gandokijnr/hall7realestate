<script setup lang="ts">
import { applicationKycFields, type ApplicationKyc } from '~~/shared/application-kyc'

const details = defineModel<ApplicationKyc>({ required:true })
</script>

<template>
  <fieldset class="stack">
    <legend class="font-semibold">Personal, residential and employment details</legend>
    <div class="cards">
      <label v-for="field in applicationKycFields" :key="field.key">{{ field.label }}
        <input :type="field.type" :maxlength="field.type === 'text' ? 150 : undefined" v-model="details[field.key]">
      </label>
    </div>
  </fieldset>
</template>
