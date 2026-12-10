<script setup lang="ts">
type TemplateRow = { property_type:string;sequence:number;name:string;description:string;weight:number;is_active:boolean }
type EditableMilestone = { name:string;description:string;weight:number }
const request = useErpApi()
const propertyType = ref('default')
const activeType = ref('default')
const milestones = ref<EditableMilestone[]>([])
const feedback = ref('')
const saving = ref(false)
const { data,error,status,refresh } = await useLazyAsyncData(
  'construction-milestone-templates',
  () => request<{templates:TemplateRow[]}>('/api/construction/templates'),
  { server:false },
)
const types = computed(() => [...new Set((data.value?.templates ?? []).map(item=>item.property_type))])
const totalWeight = computed(() => milestones.value.reduce((sum,item)=>sum+Number(item.weight||0),0))
function chooseType(type:string) {
  activeType.value = type
  propertyType.value = type === 'default' ? '' : type
  const selected = (data.value?.templates ?? []).filter(item=>item.property_type===type)
    .sort((a,b)=>a.sequence-b.sequence)
  milestones.value = selected.map(({name,description,weight})=>({name,description,weight:Number(weight)}))
}
watch(data,value => { if (value && !milestones.value.length) chooseType('default') },{ immediate:true })
function useDefault(type:string) {
  const defaults = (data.value?.templates ?? []).filter(item=>item.property_type==='default')
    .sort((a,b)=>a.sequence-b.sequence)
  propertyType.value = type
  activeType.value = type
  milestones.value = defaults.map(({name,description,weight})=>({name,description,weight:Number(weight)}))
}
function addMilestone() {
  if (milestones.value.length >= 20) return
  milestones.value.push({name:'',description:'',weight:0})
}
function removeMilestone(index:number) {
  if (milestones.value.length <= 1) return
  milestones.value.splice(index,1)
}
async function save() {
  if (saving.value) return
  saving.value = true; feedback.value = ''
  try {
    await request('/api/construction/templates',{
      method:'PUT',body:{propertyType:propertyType.value || 'default',milestones:milestones.value},
    })
    await refresh()
    chooseType((propertyType.value || 'default').toLowerCase())
    feedback.value = 'Milestone template saved. Existing construction timelines are unchanged.'
  } catch (issue) {
    const data = issue && typeof issue==='object' && 'data' in issue
      ? (issue as {data?:{statusMessage?:string}}).data : undefined
    feedback.value = data?.statusMessage ?? 'Milestone template could not be saved.'
  } finally { saving.value = false }
}
</script>

<template>
  <details class="rounded-xl border border-[#dce7e0] bg-white p-5">
    <summary class="cursor-pointer font-bold text-[#173b2e]">Configure construction milestone templates</summary>
    <div class="mt-4 grid gap-4">
      <p class="text-sm text-[#52675b]">Set property-type-specific milestones. Weights must total 100%. Changes apply to new construction records; existing progress history remains intact.</p>
      <p v-if="status==='pending' && !data" role="status">Loading templates…</p>
      <p v-else-if="error" role="alert">Templates could not be loaded. <button type="button" @click="refresh()">Retry</button></p>
      <template v-else-if="data">
        <div class="flex flex-wrap items-end gap-3">
          <label>Existing template
            <select :value="activeType" @change="chooseType(($event.target as HTMLSelectElement).value)">
              <option v-for="type in types" :key="type" :value="type">{{ type==='default'?'Default template':type }}</option>
            </select>
          </label>
          <label>Property type for saved template
            <input v-model.trim="propertyType" maxlength="50" placeholder="e.g. house">
          </label>
          <button type="button" class="min-h-11 rounded-lg border border-[#b9ccc1] px-3 font-semibold" @click="useDefault(propertyType || 'default')">Copy default milestones</button>
        </div>
        <div class="grid gap-3">
          <article v-for="(item,index) in milestones" :key="index" class="grid items-end gap-3 rounded-lg bg-[#f3f7f4] p-3 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.5fr)_8rem_auto]">
            <label>Milestone name <input v-model.trim="item.name" maxlength="100" required></label>
            <label>Description <input v-model.trim="item.description" maxlength="1000"></label>
            <label>Weight (%) <input v-model.number="item.weight" type="number" min="0" max="100" step="0.01" required></label>
            <button type="button" aria-label="Remove milestone" class="min-h-11 rounded-lg border border-[#d4b8b2] px-3 text-[#963d31]" :disabled="milestones.length<=1" @click="removeMilestone(index)">Remove</button>
          </article>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <span :class="Math.abs(totalWeight-100)<0.001?'text-[#28513d]':'text-[#963d31]'">Total weight: {{ totalWeight.toFixed(2) }}%</span>
          <div class="flex gap-2">
            <button type="button" class="min-h-11 rounded-lg border border-[#b9ccc1] px-3 font-semibold" :disabled="milestones.length>=20" @click="addMilestone">Add milestone</button>
            <button type="button" class="min-h-11 rounded-lg bg-[#173d31] px-4 font-semibold text-white" :disabled="saving || Math.abs(totalWeight-100)>=0.001" @click="save">Save template</button>
          </div>
        </div>
        <p v-if="feedback" role="status">{{ feedback }}</p>
      </template>
    </div>
  </details>
</template>
