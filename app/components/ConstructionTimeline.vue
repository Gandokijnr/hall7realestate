<script setup lang="ts">
type Milestone = {
  id?:string
  sequence:number
  name:string
  status:string
  progress:number
  planned_completion?:string | null
}

defineProps<{ milestones:Milestone[]; overallProgress:number; selectedId?:string; readonly?:boolean }>()
const emit = defineEmits<{ select:[milestone:Milestone] }>()
const names:Record<string,string> = {
  upcoming:'Upcoming',
  in_progress:'In progress',
  completed:'Completed',
  delayed:'Delayed',
  on_hold:'On hold',
  not_applicable:'Not applicable',
}
const circleStyle:Record<string,string> = {
  upcoming:'border-[#b8c5bd] bg-white text-[#526359]',
  in_progress:'border-[#c79a24] bg-[#fff9e8] text-[#815f0b]',
  completed:'border-[#c79a24] bg-[#c79a24] text-white',
  delayed:'border-[#b54235] bg-[#fff1ef] text-[#9d3026]',
  on_hold:'border-[#9a7522] bg-[#fbf6e8] text-[#755a19]',
  not_applicable:'border-[#d2dbd5] bg-[#f1f4f2] text-[#67766d]',
}
</script>

<template>
  <div class="grid gap-3">
    <div class="h-3 overflow-hidden rounded-full bg-[#e7ece9]" role="progressbar"
      aria-label="Overall construction progress" :aria-valuenow="Math.round(overallProgress)"
      aria-valuemin="0" aria-valuemax="100">
      <div class="h-full rounded-full bg-[#c79a24] transition-[width]" :style="{ width: Math.round(overallProgress) + '%' }" />
    </div>
    <div class="overflow-x-auto pb-2">
      <ol class="flex min-w-max items-start gap-0">
        <li v-for="milestone in milestones" :key="milestone.id ?? milestone.sequence" class="grid w-32 justify-items-center text-center">
          <button type="button" class="grid justify-items-center gap-2 rounded-lg p-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#426653] disabled:cursor-default"
            :class="{ 'bg-[#f4f7f5]': selectedId && selectedId === milestone.id }"
            :aria-label="milestone.name + ', ' + names[milestone.status] + ', ' + milestone.progress + ' percent'"
            :aria-pressed="selectedId === milestone.id" :disabled="readonly" @click="emit('select',milestone)">
            <span class="grid size-9 place-items-center rounded-full border-2 font-bold" :class="circleStyle[milestone.status] ?? circleStyle.upcoming">
              <UIcon v-if="milestone.status === 'completed'" name="i-lucide-check" aria-hidden="true" />
              <UIcon v-else-if="milestone.status === 'delayed'" name="i-lucide-triangle-alert" aria-hidden="true" />
              <span v-else>{{ milestone.sequence }}</span>
            </span>
            <span class="font-semibold text-[#233b30]">{{ milestone.name }}</span>
            <span class="text-xs text-[#56685e]">{{ names[milestone.status] ?? milestone.status }} · {{ milestone.progress }}%</span>
          </button>
        </li>
      </ol>
    </div>
  </div>
</template>
