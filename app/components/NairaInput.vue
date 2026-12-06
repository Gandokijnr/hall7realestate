<script setup lang="ts">
import { groupNairaDigits, normalizeNaira } from '~~/shared/naira'

const model = defineModel<string>({ required:true })
const props = defineProps<{ allowZero?:boolean }>()
const display = ref(model.value ? groupNairaDigits(model.value) : '')
const field = ref<HTMLInputElement>()
let emitted = model.value

watch(model, (value) => {
  if (value === emitted) return
  emitted = value
  display.value = value ? groupNairaDigits(value) : ''
  field.value?.setCustomValidity('')
})

function processInput(event: Event) {
  const input = event.target as HTMLInputElement
  const entered = input.value
  const asDigits = (value: string) => value.trimStart().replace(/^₦\s*/, '').replaceAll(',', '')
  const plain = asDigits(entered).trimEnd()
  const editable = /^\d*(?:\.\d{0,2})?$/.test(plain)
  const normalized = editable ? normalizeNaira(plain) : null
  const valid = normalized !== null && (props.allowZero || normalized !== '0.00')
  const formatted = editable ? groupNairaDigits(plain) : entered
  const preceding = asDigits(entered.slice(0, input.selectionStart ?? entered.length)).length

  emitted = valid ? normalized : ''
  model.value = emitted
  display.value = formatted
  const invalidMessage = props.allowZero ? 'Enter an amount with up to two decimal places.'
    : 'Enter an amount of at least ₦0.01 with up to two decimal places.'
  input.setCustomValidity(entered && !valid ? invalidMessage : '')

  if (input.value !== formatted) {
    input.value = formatted
    let caret = 0
    let digits = 0
    while (caret < formatted.length && digits < preceding) {
      if (formatted[caret] !== ',') digits++
      caret++
    }
    input.setSelectionRange(caret, caret)
  }
}

function finishInput(event: FocusEvent) {
  if (!model.value) return
  const formatted = groupNairaDigits(model.value)
  const input = event.target as HTMLInputElement
  display.value = formatted
  input.value = formatted
}
</script>

<template>
  <input ref="field" type="text" inputmode="decimal" :value="display" @input="processInput" @blur="finishInput">
</template>
