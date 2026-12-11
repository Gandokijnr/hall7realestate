<script setup lang="ts">
import { formatDate, formatDateTime } from '~/utils/roles'

const route = useRoute()
const id = String(route.params.id)
const request = useErpApi()
type Officer = { id:string; first_name:string; last_name:string }
type Milestone = {
  id:string; sequence:number; name:string; description:string; weight:number; planned_start:string | null
  planned_completion:string | null; actual_start:string | null; actual_completion:string | null
  progress:number; status:string; assigned_officer_id:string | null; progress_remarks:string | null
  client_visible:boolean; updated_at:string
}
type Document = { id:string; milestone_id:string | null; title:string; description:string; category:string; mime_type:string; file_size:number; visibility:string; created_at:string }
type RecordDetail = {
  id:string; transaction_id:string; project_id:string; property_type:string; property_unit:string | null
  current_milestone_id:string | null
  tracking_type:string; status:string; assigned_officer_id:string | null; commencement_date:string | null
  expected_completion_date:string | null; overall_progress:number; updated_at:string
  property_projects:{name:string;location:string} | null
  client_accounts:{account_number:string} | null
  customers:{full_name:string} | null
  advisor:{first_name:string;last_name:string} | null
  assigned_officer:{id:string;first_name:string;last_name:string} | null
}
type DailyReport = {
  id:string; report_date:string; milestone_id:string | null; activities:string; work_completed:string
  materials_used:string; observations:string; challenges:string; next_activities:string; status:string; submitted_at:string | null
}
type WeeklyReport = {
  id:string; period_start:string; period_end:string; previous_progress:number; current_progress:number
  activities_completed:string; current_stage:string; challenges:string; next_activities:string
  management_remarks:string; client_summary:string | null; status:string; published_at:string | null
}
type Update = {
  id:string; milestone_id:string | null; previous_progress:number | null; new_progress:number | null
  previous_status:string | null; new_status:string | null; remarks:string; reason:string | null; created_at:string
}
type Workspace = {
  record:RecordDetail; milestones:Milestone[]; updates:Update[]; dailyReports:DailyReport[]
  weeklyReports:WeeklyReport[]; documents:Document[]; remarks:{id:string;body:string;created_at:string}[]
  officers:Officer[]; canManage:boolean; canManageRemarks:boolean
}
const { data,error,status,refresh } = await useLazyAsyncData<Workspace>(
  'construction-record-' + id,
  () => request<Workspace>('/api/construction/'+id),
  { server:false },
)
const busy = ref(false)
const feedback = ref('')
const mediaError = ref('')
const tab = ref('overview')
const tabs = [
  { id:'overview',label:'Overview' },{ id:'timeline',label:'Construction timeline' },
  { id:'daily',label:'Daily reports' },{ id:'weekly',label:'Weekly reports' },
  { id:'documents',label:'Project documents' },{ id:'history',label:'Progress history' },
  { id:'notifications',label:'Management remarks' },
]
const selectedId = ref('')
const currentStageName = computed(() => data.value?.milestones.find(
  item => item.id === data.value?.record.current_milestone_id,
)?.name ?? 'Not set')
const selectedMilestone = computed(() => data.value?.milestones.find(item => item.id === selectedId.value) ?? null)
const selectedMilestoneId = computed(() => selectedMilestone.value?.id ?? '')
const milestoneForm = reactive({
  progress:0,status:'upcoming',plannedStart:'',plannedCompletion:'',actualStart:'',actualCompletion:'',
  assignedOfficerId:'',remarks:'',reason:'',clientVisible:false,
})
watch(selectedMilestone,(item) => {
  if (!item) return
  Object.assign(milestoneForm,{
    progress:Number(item.progress),status:item.status,plannedStart:item.planned_start ?? '',
    plannedCompletion:item.planned_completion ?? '',actualStart:item.actual_start ?? '',
    actualCompletion:item.actual_completion ?? '',assignedOfficerId:item.assigned_officer_id ?? '',
    remarks:item.progress_remarks ?? '',reason:'',clientVisible:item.client_visible,
  })
},{ immediate:true })
const recordForm = reactive({ assignedOfficerId:'',commencementDate:'',expectedCompletionDate:'',status:'awaiting_commencement',reason:'' })
watch(() => data.value?.record,(record) => {
  if (!record) return
  Object.assign(recordForm,{
    assignedOfficerId:record.assigned_officer_id ?? '',
    commencementDate:record.commencement_date ?? '',
    expectedCompletionDate:record.expected_completion_date ?? '',
    status:['awaiting_handover','handed_over'].includes(record.status) ? record.status : record.status,
    reason:'',
  })
},{ immediate:true })
const dailyForm = reactive({
  reportDate:new Date().toISOString().slice(0,10),milestoneId:'',activities:'',workCompleted:'',
  materialsUsed:'',observations:'',challenges:'',nextActivities:'',
})
const weeklyForm = reactive({
  periodStart:new Date().toISOString().slice(0,10),periodEnd:new Date().toISOString().slice(0,10),
  previousProgress:0,currentProgress:0,activitiesCompleted:'',currentStage:'',challenges:'',
  nextActivities:'',managementRemarks:'',clientSummary:'',
})
watch(() => data.value,(workspace) => {
  if (!workspace) return
  const progress = Number(workspace.record.overall_progress)
  weeklyForm.currentProgress = progress
  weeklyForm.previousProgress = Number(workspace.updates[0]?.previous_progress ?? progress)
  weeklyForm.currentStage = workspace.milestones.find(item => ['in_progress','delayed'].includes(item.status))?.name ?? ''
})
const uploadForm = reactive({ title:'',description:'',category:'progress_photo',visibility:'internal',milestoneId:'' })
const selectedFile = ref<File | null>(null)
const remark = ref('')
const states:Record<string,string> = {
  awaiting_commencement:'Awaiting commencement',in_progress:'In progress',delayed:'Delayed',on_hold:'On hold',
  construction_completed:'Construction completed',awaiting_handover:'Awaiting handover',handed_over:'Handed over',
  not_applicable:'Not applicable',
}
const milestoneStates = [
  { key:'upcoming',label:'Upcoming' },{ key:'in_progress',label:'In progress' },
  { key:'completed',label:'Completed' },{ key:'delayed',label:'Delayed' },
  { key:'on_hold',label:'On hold' },{ key:'not_applicable',label:'Not applicable' },
]
function selectMilestone(item:{id?:string}) {
  if (!item.id) return
  selectedId.value = item.id
}
async function saveMilestone() {
  if (!selectedMilestone.value || busy.value) return
  busy.value = true; feedback.value = ''
  try {
    await request('/api/construction/milestones/'+selectedMilestone.value.id,{
      method:'PUT',body:{
        progress:milestoneForm.status==='completed' ? 100 : ['upcoming','not_applicable'].includes(milestoneForm.status) ? 0 : Number(milestoneForm.progress),
        status:milestoneForm.status,plannedStart:milestoneForm.plannedStart || null,
        plannedCompletion:milestoneForm.plannedCompletion || null,actualStart:milestoneForm.actualStart || null,
        actualCompletion:milestoneForm.actualCompletion || null,assignedOfficerId:milestoneForm.assignedOfficerId || null,
        remarks:milestoneForm.remarks,reason:milestoneForm.reason,clientVisible:milestoneForm.clientVisible,
      },
    })
    await refresh()
    feedback.value = 'Milestone updated. Overall progress recalculated from applicable milestone weights.'
  } catch (issue) { feedback.value = getError(issue,'Milestone could not be updated.') }
  finally { busy.value = false }
}
async function saveRecord() {
  if (!data.value || busy.value) return
  busy.value = true; feedback.value = ''
  try {
    await request('/api/construction/'+id,{
      method:'PATCH',body:{
        assignedOfficerId:recordForm.assignedOfficerId || null,
        commencementDate:recordForm.commencementDate || null,
        expectedCompletionDate:recordForm.expectedCompletionDate || null,
        status:recordForm.status,reason:recordForm.reason,
      },
    })
    await refresh()
    feedback.value = 'Construction record updated.'
  } catch (issue) { feedback.value = getError(issue,'Construction record could not be updated.') }
  finally { busy.value = false }
}
async function saveDaily(submit:boolean) {
  if (busy.value) return
  busy.value = true; feedback.value = ''
  try {
    await request('/api/construction/'+id+'/reports',{
      method:'POST',body:{kind:'daily',...dailyForm,milestoneId:dailyForm.milestoneId || null,submit},
    })
    await refresh()
    feedback.value = submit ? 'Daily report submitted.' : 'Daily report saved as a draft.'
    if (submit) Object.assign(dailyForm,{activities:'',workCompleted:'',materialsUsed:'',observations:'',challenges:'',nextActivities:''})
  } catch (issue) { feedback.value = getError(issue,'Daily report could not be saved.') }
  finally { busy.value = false }
}
function compileWeekly() {
  const start = weeklyForm.periodStart
  const end = weeklyForm.periodEnd
  const reports = (data.value?.dailyReports ?? []).filter(report => report.report_date >= start && report.report_date <= end)
  weeklyForm.activitiesCompleted = reports.map(report => [report.report_date,report.work_completed,report.activities]
    .filter(Boolean).join(': ')).filter(Boolean).join('\n')
  weeklyForm.challenges = reports.map(report => report.challenges).filter(Boolean).join('\n')
  weeklyForm.nextActivities = reports.map(report => report.next_activities).filter(Boolean).join('\n')
  feedback.value = reports.length ? `${reports.length} daily reports added to the draft.` : 'No submitted daily reports found for that date range.'
}
async function saveWeekly(publish:boolean) {
  if (busy.value) return
  busy.value = true; feedback.value = ''
  try {
    await request('/api/construction/'+id+'/reports',{
      method:'POST',body:{kind:'weekly',...weeklyForm,clientSummary:weeklyForm.clientSummary || null,publish},
    })
    await refresh()
    feedback.value = publish ? 'Weekly report published to the client portal.' : 'Weekly report submitted to management.'
  } catch (issue) { feedback.value = getError(issue,'Weekly report could not be saved.') }
  finally { busy.value = false }
}
async function uploadDocument() {
  if (!selectedFile.value || !uploadForm.title.trim() || busy.value) return
  busy.value = true; mediaError.value = ''
  try {
    const body = new FormData()
    body.set('title',uploadForm.title); body.set('description',uploadForm.description)
    body.set('category',uploadForm.category); body.set('visibility',uploadForm.visibility)
    if (uploadForm.milestoneId) body.set('milestoneId',uploadForm.milestoneId)
    body.set('file',selectedFile.value)
    await request('/api/construction/'+id+'/documents',{ method:'POST',body })
    await refresh()
    selectedFile.value = null
    uploadForm.title = ''; uploadForm.description = ''
    mediaError.value = ''
  } catch (issue) { mediaError.value = getError(issue,'Document could not be uploaded.') }
  finally { busy.value = false }
}
async function openDocument(documentId:string) {
  try {
    const result = await request<{url:string}>('/api/construction/'+id+'/documents/'+documentId)
    window.open(result.url,'_blank','noopener,noreferrer')
  } catch { mediaError.value = 'The document could not be opened.' }
}
async function addRemark() {
  if (!remark.value.trim() || busy.value) return
  busy.value = true; feedback.value = ''
  try {
    await request('/api/construction/'+id+'/remarks',{method:'POST',body:{body:remark.value}})
    remark.value = ''
    await refresh()
    feedback.value = 'Management remark added.'
  } catch (issue) { feedback.value = getError(issue,'Management remark could not be added.') }
  finally { busy.value = false }
}
function getError(issue:unknown,fallback:string) {
  if (issue && typeof issue==='object' && 'data' in issue) {
    const data = (issue as {data?:{data?:{detail?:string};statusMessage?:string}}).data
    return data?.data?.detail ?? data?.statusMessage ?? fallback
  }
  return fallback
}
const assignedName = computed(() => data.value?.record.assigned_officer
  ? (data.value.record.assigned_officer.first_name+' '+data.value.record.assigned_officer.last_name).trim()
  : 'Unassigned')
</script>

<template>
  <div class="grid gap-5">
    <NuxtLink to="/dashboard/construction" class="w-fit font-semibold text-[#20513d] underline">← Construction tracking</NuxtLink>
    <p v-if="status==='pending' && !data" role="status">Loading construction workspace…</p>
    <section v-else-if="error" class="rounded-xl border border-[#e5c7c2] bg-white p-5" role="alert">
      This construction workspace could not be loaded. <button type="button" @click="refresh()">Retry</button>
    </section>
    <template v-else-if="data">
      <header class="grid gap-4 rounded-2xl bg-[#173d31] p-6 text-white md:grid-cols-[minmax(0,1fr)_12rem] md:items-end">
        <div>
          <p class="font-semibold text-[#e2c76f]">{{ data.record.client_accounts?.account_number }}</p>
          <h1 class="mt-1">{{ data.record.property_projects?.name }}</h1>
          <p class="mt-1 text-[#deebe3]">{{ data.record.property_projects?.location }} · {{ data.record.property_type }} · {{ data.record.property_unit || 'Unit not specified' }}</p>
          <p class="mt-3 text-sm text-[#deebe3]">{{ data.record.customers?.full_name }} · Advisor {{ data.record.advisor?.first_name }} {{ data.record.advisor?.last_name }}</p>
        </div>
        <div class="grid gap-2">
          <strong class="text-4xl tabular-nums">{{ Math.round(data.record.overall_progress) }}%</strong>
          <div class="h-3 overflow-hidden rounded-full bg-white/20" role="progressbar" aria-label="Overall construction progress" :aria-valuenow="Math.round(data.record.overall_progress)" aria-valuemin="0" aria-valuemax="100">
            <div class="h-full rounded-full bg-[#d7b442]" :style="{width:Math.round(data.record.overall_progress)+'%'}" />
          </div>
          <span class="text-sm">{{ states[data.record.status] }}</span>
        </div>
      </header>

      <p v-if="feedback" role="status" class="rounded-lg bg-[#edf6ef] p-3 text-[#28513d]">{{ feedback }}</p>
      <nav class="flex gap-2 overflow-x-auto border-b border-[#dce7e0]" aria-label="Construction workspace tabs">
        <button v-for="item in tabs" :key="item.id" type="button" class="min-h-11 shrink-0 border-b-2 px-3 text-sm font-semibold"
          :class="tab===item.id?'border-[#c79a24] text-[#173d31]':'border-transparent text-[#52675b]'"
          :aria-current="tab===item.id?'page':undefined" @click="tab=item.id">{{ item.label }}</button>
      </nav>

      <section v-if="tab==='overview'" class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,.7fr)]">
        <article class="grid content-start gap-4 rounded-xl border border-[#dce7e0] bg-white p-5">
          <h2>Property and client</h2>
          <dl class="grid gap-3 sm:grid-cols-2">
            <div><dt class="text-sm text-[#52675b]">Client reference</dt><dd class="font-semibold">{{ data.record.client_accounts?.account_number }}</dd></div>
            <div><dt class="text-sm text-[#52675b]">Property subscription</dt><dd class="font-semibold">{{ data.record.transaction_id }}</dd></div>
            <div><dt class="text-sm text-[#52675b]">Assigned advisor</dt><dd class="font-semibold">{{ data.record.advisor?.first_name }} {{ data.record.advisor?.last_name }}</dd></div>
            <div><dt class="text-sm text-[#52675b]">Project officer</dt><dd class="font-semibold">{{ assignedName }}</dd></div>
            <div><dt class="text-sm text-[#52675b]">Current project stage</dt><dd class="font-semibold">{{ currentStageName }}</dd></div>
            <div><dt class="text-sm text-[#52675b]">Tracking type</dt><dd class="font-semibold">{{ data.record.tracking_type.replaceAll('_',' ') }}</dd></div>
            <div><dt class="text-sm text-[#52675b]">Last updated</dt><dd class="font-semibold">{{ formatDateTime(data.record.updated_at) }}</dd></div>
          </dl>
          <p class="rounded-lg bg-[#f3f7f4] p-3 text-sm">Construction tracking activates only after the configured verified-payment requirement is satisfied. Financial information is not shown in this workspace.</p>
        </article>
        <form v-if="data.canManage" class="grid content-start gap-3 rounded-xl border border-[#dce7e0] bg-white p-5" @submit.prevent="saveRecord">
          <h2>Assignment and dates</h2>
          <label>Project officer
            <select v-model="recordForm.assignedOfficerId">
              <option value="">Unassigned</option>
              <option v-for="person in data.officers" :key="person.id" :value="person.id">{{ person.first_name }} {{ person.last_name }}</option>
            </select>
          </label>
          <label>Commencement date <input v-model="recordForm.commencementDate" type="date"></label>
          <label>Estimated completion <input v-model="recordForm.expectedCompletionDate" type="date"></label>
          <label>Construction status
            <select v-model="recordForm.status">
              <option v-for="key in ['awaiting_commencement','in_progress','delayed','on_hold','construction_completed','awaiting_handover','handed_over','not_applicable']"
                :key="key" :value="key" :disabled="['construction_completed','not_applicable'].includes(key)">{{ states[key] }}</option>
            </select>
          </label>
          <label v-if="['delayed','handed_over'].includes(recordForm.status)">Reason / handover note <textarea v-model="recordForm.reason" required maxlength="2000" /></label>
          <p class="text-xs text-[#52675b]">Handover is recorded explicitly and is not inferred from milestone completion.</p>
          <button class="min-h-11 rounded-lg bg-[#173d31] px-4 font-semibold text-white" :disabled="busy">Save construction settings</button>
        </form>
      </section>

      <section v-else-if="tab==='timeline'" class="grid gap-4">
        <article class="grid gap-4 rounded-xl border border-[#dce7e0] bg-white p-5">
          <div><h2>Construction timeline</h2><p class="text-sm text-[#52675b]">Milestone weights drive the overall progress calculation; non-applicable stages are excluded and remaining weights are normalized.</p></div>
          <p v-if="data.record.tracking_type==='not_applicable'" class="rounded-lg bg-[#f3f7f4] p-4">This is a land-only subscription. Building construction tracking is not applicable.</p>
          <ConstructionTimeline v-else :milestones="data.milestones" :overall-progress="Number(data.record.overall_progress)"
            :selected-id="selectedId" :readonly="!data.canManage" @select="selectMilestone" />
        </article>
        <article v-if="selectedMilestone" class="grid gap-4 rounded-xl border border-[#dce7e0] bg-white p-5">
          <header><h2>{{ selectedMilestone.name }}</h2><p class="text-sm text-[#52675b]">{{ selectedMilestone.description }} · {{ selectedMilestone.weight }}% weight</p></header>
          <div class="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,.7fr)]">
            <form v-if="data.canManage" class="grid gap-3" @submit.prevent="saveMilestone">
              <div class="grid gap-3 sm:grid-cols-2">
                <label>Status
                  <select v-model="milestoneForm.status" @change="milestoneForm.status==='completed' ? milestoneForm.progress=100 : ['upcoming','not_applicable'].includes(milestoneForm.status) ? milestoneForm.progress=0 : undefined">
                    <option v-for="item in milestoneStates" :key="item.key" :value="item.key">{{ item.label }}</option>
                  </select>
                </label>
                <label>Progress (%) <input v-model.number="milestoneForm.progress" type="number" min="0" max="100" step="1" :disabled="['upcoming','completed','not_applicable'].includes(milestoneForm.status)"></label>
                <label>Planned start <input v-model="milestoneForm.plannedStart" type="date"></label>
                <label>Planned completion <input v-model="milestoneForm.plannedCompletion" type="date"></label>
                <label>Actual start <input v-model="milestoneForm.actualStart" type="date"></label>
                <label>Actual completion <input v-model="milestoneForm.actualCompletion" type="date"></label>
                <label class="sm:col-span-2">Assigned Project Officer
                  <select v-model="milestoneForm.assignedOfficerId"><option value="">Use construction record assignment</option>
                    <option v-for="person in data.officers" :key="person.id" :value="person.id">{{ person.first_name }} {{ person.last_name }}</option>
                  </select>
                </label>
              </div>
              <label>Progress remarks <textarea v-model="milestoneForm.remarks" maxlength="2000" /></label>
              <label v-if="Number(milestoneForm.progress)<Number(selectedMilestone.progress)">Reason for reducing progress <textarea v-model="milestoneForm.reason" required maxlength="2000" /></label>
              <label class="flex items-start gap-2"><input v-model="milestoneForm.clientVisible" type="checkbox" class="mt-1">
                <span>Publish this milestone update to the client portal</span></label>
              <button class="min-h-11 rounded-lg bg-[#173d31] px-4 font-semibold text-white" :disabled="busy">Save milestone and recalculate progress</button>
            </form>
            <div v-else class="grid content-start gap-2 rounded-lg bg-[#f3f7f4] p-4">
              <strong>{{ selectedMilestone.status.replaceAll('_',' ') }} · {{ selectedMilestone.progress }}%</strong>
              <p>{{ selectedMilestone.progress_remarks || 'No published milestone remarks.' }}</p>
              <p>Planned completion: {{ formatDate(selectedMilestone.planned_completion) }}</p>
            </div>
            <div class="grid content-start gap-3">
              <h3 class="font-bold">Milestone media</h3>
              <p v-if="!data.documents.filter(item=>item.milestone_id===selectedMilestoneId).length" class="text-sm text-[#52675b]">No supporting files.</p>
              <button v-for="doc in data.documents.filter(item=>item.milestone_id===selectedMilestoneId)" :key="doc.id" type="button"
                class="text-left font-semibold text-[#20513d] underline" @click="openDocument(doc.id)">{{ doc.title }} · {{ doc.visibility==='client'?'Client visible':'Internal' }}</button>
              <h3 class="mt-2 font-bold">Milestone history</h3>
              <p v-if="!data.updates.filter(item=>item.milestone_id===selectedMilestoneId).length" class="text-sm text-[#52675b]">No progress changes recorded.</p>
              <article v-for="update in data.updates.filter(item=>item.milestone_id===selectedMilestoneId)" :key="update.id" class="border-t border-[#e6eee9] pt-2 text-sm">
                <strong>{{ update.previous_progress ?? 0 }}% → {{ update.new_progress ?? 0 }}%</strong>
                <p>{{ update.remarks || update.reason }}</p><small>{{ formatDateTime(update.created_at) }}</small>
              </article>
            </div>
          </div>
        </article>
      </section>

      <section v-else-if="tab==='daily'" class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,.8fr)]">
        <form v-if="data.canManage" class="grid content-start gap-3 rounded-xl border border-[#dce7e0] bg-white p-5" @submit.prevent="saveDaily(false)">
          <h2>Daily construction report</h2>
          <label>Report date <input v-model="dailyForm.reportDate" type="date" required></label>
          <label>Current milestone <select v-model="dailyForm.milestoneId"><option value="">Choose milestone (optional)</option>
            <option v-for="item in data.milestones" :key="item.id" :value="item.id">{{ item.name }}</option></select></label>
          <label>Activities carried out <textarea v-model="dailyForm.activities" maxlength="4000" /></label>
          <label>Work completed <textarea v-model="dailyForm.workCompleted" maxlength="4000" /></label>
          <label>Materials used <textarea v-model="dailyForm.materialsUsed" maxlength="2000" /></label>
          <label>Site observations <textarea v-model="dailyForm.observations" maxlength="3000" /></label>
          <label>Challenges or delays <textarea v-model="dailyForm.challenges" maxlength="3000" /></label>
          <label>Planned next activities <textarea v-model="dailyForm.nextActivities" maxlength="3000" /></label>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="min-h-11 rounded-lg border border-[#b9ccc1] px-4 font-semibold" :disabled="busy" @click="saveDaily(false)">Save draft</button>
            <button type="button" class="min-h-11 rounded-lg bg-[#173d31] px-4 font-semibold text-white" :disabled="busy" @click="saveDaily(true)">Submit daily report</button>
          </div>
        </form>
        <section class="grid content-start gap-3 rounded-xl border border-[#dce7e0] bg-white p-5">
          <h2>Daily report history</h2>
          <p v-if="!data.dailyReports.length" class="text-sm text-[#52675b]">No daily reports have been recorded.</p>
          <article v-for="report in data.dailyReports" :key="report.id" class="grid gap-1 border-t border-[#e6eee9] pt-3">
            <div class="flex flex-wrap justify-between gap-2"><strong>{{ formatDate(report.report_date) }}</strong><span class="text-xs">{{ report.status }}</span></div>
            <p>{{ report.work_completed || report.activities || 'No activity details' }}</p>
            <p v-if="report.challenges"><strong>Challenges:</strong> {{ report.challenges }}</p>
          </article>
        </section>
      </section>

      <section v-else-if="tab==='weekly'" class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,.8fr)]">
        <form v-if="data.canManage" class="grid content-start gap-3 rounded-xl border border-[#dce7e0] bg-white p-5" @submit.prevent="saveWeekly(false)">
          <div class="flex flex-wrap items-center justify-between gap-2"><h2>Weekly progress report</h2>
            <button type="button" class="text-sm font-semibold text-[#20513d] underline" @click="compileWeekly">Compile from daily reports</button></div>
          <div class="grid gap-3 sm:grid-cols-2">
            <label>Period start <input v-model="weeklyForm.periodStart" type="date" required></label>
            <label>Period end <input v-model="weeklyForm.periodEnd" type="date" required></label>
            <label>Previous progress (%) <input v-model.number="weeklyForm.previousProgress" type="number" min="0" max="100"></label>
            <label>Current progress (%) <input v-model.number="weeklyForm.currentProgress" type="number" min="0" max="100"></label>
          </div>
          <label>Current construction stage <input v-model="weeklyForm.currentStage" maxlength="150"></label>
          <label>Activities completed <textarea v-model="weeklyForm.activitiesCompleted" maxlength="4000" /></label>
          <label>Challenges and delays <textarea v-model="weeklyForm.challenges" maxlength="3000" /></label>
          <label>Expected activities next week <textarea v-model="weeklyForm.nextActivities" maxlength="3000" /></label>
          <label>Management remarks <textarea v-model="weeklyForm.managementRemarks" maxlength="3000" /></label>
          <label>Client-friendly summary (required to publish) <textarea v-model="weeklyForm.clientSummary" maxlength="3000" /></label>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="min-h-11 rounded-lg border border-[#b9ccc1] px-4 font-semibold" :disabled="busy" @click="saveWeekly(false)">Submit to management</button>
            <button type="button" class="min-h-11 rounded-lg bg-[#173d31] px-4 font-semibold text-white" :disabled="busy" @click="saveWeekly(true)">Publish client update</button>
          </div>
        </form>
        <section class="grid content-start gap-3 rounded-xl border border-[#dce7e0] bg-white p-5">
          <h2>Weekly report history</h2>
          <p v-if="!data.weeklyReports.length" class="text-sm text-[#52675b]">No weekly reports have been prepared.</p>
          <article v-for="report in data.weeklyReports" :key="report.id" class="grid gap-1 border-t border-[#e6eee9] pt-3">
            <strong>{{ formatDate(report.period_start) }} – {{ formatDate(report.period_end) }} · {{ report.status }}</strong>
            <p>{{ report.client_summary || report.activities_completed || 'No summary' }}</p>
            <small>{{ report.previous_progress }}% → {{ report.current_progress }}%</small>
          </article>
        </section>
      </section>

      <section v-else-if="tab==='documents'" class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,.8fr)]">
        <form v-if="data.canManage" class="grid content-start gap-3 rounded-xl border border-[#dce7e0] bg-white p-5" @submit.prevent="uploadDocument">
          <h2>Add project document or media</h2>
          <label>Title <input v-model.trim="uploadForm.title" maxlength="150" required></label>
          <label>Description <textarea v-model="uploadForm.description" maxlength="1000" /></label>
          <label>Category
            <select v-model="uploadForm.category"><option value="progress_photo">Progress photo</option><option value="progress_video">Progress video</option>
              <option value="inspection">Site inspection</option><option value="architectural">Architectural</option>
              <option value="construction_report">Construction report</option><option value="completion_certificate">Completion certificate</option>
              <option value="handover">Handover</option><option value="other">Other</option></select>
          </label>
          <label>Associated milestone <select v-model="uploadForm.milestoneId"><option value="">Construction record</option>
            <option v-for="item in data.milestones" :key="item.id" :value="item.id">{{ item.name }}</option></select></label>
          <label>Visibility <select v-model="uploadForm.visibility"><option value="internal">Internal only</option><option value="client">Client visible</option></select></label>
          <label>Photo, video or PDF <input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime,application/pdf" required
            @change="selectedFile=($event.target as HTMLInputElement).files?.[0] ?? null"></label>
          <p class="text-xs text-[#52675b]">Images are compressed to WebP. Videos retain their format and audio. Maximum size: 50 MB.</p>
          <p v-if="mediaError" role="alert">{{ mediaError }}</p>
          <button class="min-h-11 rounded-lg bg-[#173d31] px-4 font-semibold text-white" :disabled="busy || !selectedFile">Upload securely</button>
        </form>
        <section class="grid content-start gap-3 rounded-xl border border-[#dce7e0] bg-white p-5">
          <h2>Project documents</h2>
          <p v-if="!data.documents.length" class="text-sm text-[#52675b]">No documents or media are available.</p>
          <button v-for="doc in data.documents" :key="doc.id" type="button" class="grid gap-1 border-t border-[#e6eee9] pt-3 text-left"
            @click="openDocument(doc.id)">
            <strong class="text-[#20513d] underline">{{ doc.title }}</strong>
            <span class="text-sm">{{ doc.category.replaceAll('_',' ') }} · {{ doc.visibility==='client'?'Client visible':'Internal only' }}</span>
            <small>{{ doc.description }} · {{ (doc.file_size/1024/1024).toFixed(1) }} MB · {{ formatDate(doc.created_at) }}</small>
          </button>
        </section>
      </section>

      <section v-else-if="tab==='history'" class="grid gap-4 lg:grid-cols-2">
        <article class="grid content-start gap-3 rounded-xl border border-[#dce7e0] bg-white p-5">
          <h2>Progress history</h2>
          <p v-if="!data.updates.length" class="text-sm text-[#52675b]">Progress changes will be recorded here.</p>
          <article v-for="update in data.updates" :key="update.id" class="grid gap-1 border-t border-[#e6eee9] pt-3 text-sm">
            <strong>{{ update.previous_status?.replaceAll('_',' ') || 'Created' }} → {{ update.new_status?.replaceAll('_',' ') }} · {{ update.previous_progress ?? 0 }}% → {{ update.new_progress ?? 0 }}%</strong>
            <p>{{ update.remarks }} <span v-if="update.reason">{{ update.reason }}</span></p><small>{{ formatDateTime(update.created_at) }}</small>
          </article>
        </article>
        <article class="grid content-start gap-3 rounded-xl border border-[#dce7e0] bg-white p-5">
          <h2>Audit history</h2><p class="text-sm text-[#52675b]">Progress revisions are recorded with the responsible user and change reason.</p>
          <ul class="grid gap-2">
            <li v-for="item in data.updates" :key="'audit-'+item.id" class="border-t border-[#e6eee9] pt-2 text-sm">
              {{ item.reason || item.remarks || 'Milestone update' }} · {{ formatDateTime(item.created_at) }}
            </li>
          </ul>
        </article>
      </section>

      <section v-else class="grid gap-4 lg:grid-cols-2">
        <form v-if="data.canManageRemarks" class="grid content-start gap-3 rounded-xl border border-[#dce7e0] bg-white p-5" @submit.prevent="addRemark">
          <h2>Internal management remark</h2>
          <p class="text-sm text-[#52675b]">Visible only to Project, Administration and COO personnel.</p>
          <label>Remark or instruction <textarea v-model="remark" maxlength="3000" required /></label>
          <button class="min-h-11 rounded-lg bg-[#173d31] px-4 font-semibold text-white" :disabled="busy">Add internal remark</button>
        </form>
        <section class="grid content-start gap-3 rounded-xl border border-[#dce7e0] bg-white p-5">
          <h2>Management remarks</h2>
          <p v-if="!data.remarks.length" class="text-sm text-[#52675b]">No internal management remarks.</p>
          <article v-for="item in data.remarks" :key="item.id" class="border-t border-[#e6eee9] pt-3">
            <p>{{ item.body }}</p><small>{{ formatDateTime(item.created_at) }}</small>
          </article>
        </section>
      </section>
    </template>
  </div>
</template>
