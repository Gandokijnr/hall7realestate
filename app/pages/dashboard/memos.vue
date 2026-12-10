<script setup lang="ts">
import { formatDateTime, roleLabel, type RoleKey } from '~/utils/roles'

definePageMeta({ middleware:'workspace',layout:'workspace' })
const auth = useAuthStore()
if (!auth.isStaff) throw createError({ statusCode:403 })

interface Thread {
  id:string; subject:string; colleague:string; colleague_role:RoleKey
}
interface InboxThread extends Thread {
  updated_at:string; unread:number
}
interface MemoMessage {
  id:string; sender_id:string; body:string; created_at:string
  attachments:{ id:string; media_type:'image'|'video'; url:string }[]
}
interface Conversation {
  thread:Thread; messages:MemoMessage[]; hasNext:boolean
}
interface Colleague {
  id:string; name:string; role:RoleKey
}

const route = useRoute()
const request = useErpApi()
const client = useSupabase()
const userId = auth.profile?.id
const threadId = computed(() => typeof route.query.thread === 'string' ? route.query.thread : '')
const inboxPage = ref(1)
const messagePage = ref(1)
const directory = ref<Colleague[]>([])
const directoryLoading = ref(false)
const directoryError = ref('')
const composing = ref(false)
const sending = ref(false)
const feedback = ref('')
const attachmentFeedback = ref('')
const recipientPickerExpanded = ref(false)
const attachments = ref<File[]>([])
const form = reactive({ recipients:[] as string[],subject:'',body:'' })
const reply = ref('')
const currentRole = ref('')
const recipientSearch = ref('')

const { data:inbox,status:inboxStatus,error:inboxError,refresh:refreshInbox } = await useLazyAsyncData('memo-inbox-' + userId,
  () => request<{ threads:InboxThread[];hasNext:boolean }>('/api/memos',{ query:{ page:inboxPage.value } }),
  { server:false,watch:[inboxPage] })
const { data:conversation,status:messageStatus,error:messageError,refresh:refreshConversation } = await useLazyAsyncData(
  'memo-conversation-' + userId,
  () => threadId.value ? request<Conversation>('/api/memos/' + encodeURIComponent(threadId.value),{
    query:{ page:messagePage.value },
  }) : Promise.resolve(null),
  { server:false,watch:[threadId,messagePage] },
)
const openConversation = computed(() => conversation.value?.thread.id === threadId.value ? conversation.value : null)
const staffRoles = computed(() => [...new Set(directory.value.map(colleague => colleague.role))])
const recipients = computed(() => {
  const search = recipientSearch.value.trim().toLocaleLowerCase()
  return directory.value.filter(colleague => {
    const matchesRole = !currentRole.value || colleague.role === currentRole.value
    const matchesSearch = [colleague.name,colleague.role,roleLabel(colleague.role)]
      .some(value => value.toLocaleLowerCase().includes(search))
    return matchesRole && matchesSearch
  })
})
const selectedColleagues = computed(() => directory.value.filter(colleague => form.recipients.includes(colleague.id)))
const visibleRecipientIds = computed(() => recipients.value.map(colleague => colleague.id))
const allVisibleSelected = computed(() => visibleRecipientIds.value.length > 0
  && visibleRecipientIds.value.every(id => form.recipients.includes(id)))
const remainingRecipientSlots = computed(() => Math.max(0,100-form.recipients.length))
const visibleUnselectedCount = computed(() => visibleRecipientIds.value.filter(id => !form.recipients.includes(id)).length)
watch(threadId, () => {
  messagePage.value = 1
  composing.value = false
  reply.value = ''
  attachments.value = []
  attachmentFeedback.value = ''
  feedback.value = ''
}, { flush:'sync' })

watch(openConversation, async (data) => {
  const latest = data?.messages.at(-1)
  if (!data || !latest || messagePage.value !== 1) return
  try {
    await request('/api/memos/' + data.thread.id + '/read',{ method:'PUT',body:{ through:latest.created_at } })
    await refreshInbox({ dedupe:'defer' })
  } catch {
    // The conversation stays available if updating the unread count fails.
  }
})

let stopRealtime: (() => void) | undefined
onMounted(() => {
  if (!userId) return
  const channel = client.channel('memos-' + userId)
    .on('postgres_changes',{ event:'INSERT',schema:'public',table:'notifications',filter:'user_id=eq.' + userId },event => {
      if (event.new.entity !== 'internal_memo') return
      void refreshInbox({ dedupe:'defer' })
      if (threadId.value === event.new.entity_id && messagePage.value === 1) void refreshConversation({ dedupe:'defer' })
    }).subscribe()
  stopRealtime = () => { void client.removeChannel(channel) }
})
onBeforeUnmount(() => stopRealtime?.())

async function newMemo() {
  await navigateTo('/dashboard/memos')
  composing.value = true
  feedback.value = ''
  attachments.value = []
  attachmentFeedback.value = ''
  recipientPickerExpanded.value = false
  if (directory.value.length || directoryLoading.value) return
  directoryLoading.value = true
  directoryError.value = ''
  try {
    const result = await request<{ colleagues:Colleague[] }>('/api/memos/directory')
    directory.value = result.colleagues
  } catch {
    directoryError.value = 'The staff directory could not be loaded.'
  } finally {
    directoryLoading.value = false
  }
}

function addAttachments(event: Event) {
  const input = event.currentTarget as HTMLInputElement
  const selected = Array.from(input.files || [])
  input.value = ''
  attachmentFeedback.value = ''
  const supported = selected.every(file => [
    'image/jpeg','image/png','image/webp','video/mp4','video/webm','video/quicktime',
  ].includes(file.type))
  const withinSizeLimit = selected.every(file => file.size <= 20 * 1024 * 1024)
    && attachments.value.reduce((total,file) => total + file.size,0)
      + selected.reduce((total,file) => total + file.size,0) <= 25 * 1024 * 1024
  if (!supported) {
    attachmentFeedback.value = 'Use JPG, PNG or WebP pictures, or MP4, WebM or MOV videos.'
  } else if (attachments.value.length + selected.length > 5) {
    attachmentFeedback.value = 'Attach up to five pictures or videos.'
  } else if (!withinSizeLimit) {
    attachmentFeedback.value = 'Each attachment must be 20 MB or less and all attachments 25 MB or less.'
  } else {
    attachments.value.push(...selected)
  }
}

function removeAttachment(index: number) {
  attachments.value.splice(index,1)
  attachmentFeedback.value = ''
}

function removeRecipient(id: string) {
  form.recipients = form.recipients.filter(recipient => recipient !== id)
}

function toggleVisibleRecipients() {
  if (allVisibleSelected.value) {
    const visible = new Set(visibleRecipientIds.value)
    form.recipients = form.recipients.filter(id => !visible.has(id))
    return
  }
  if (visibleUnselectedCount.value > remainingRecipientSlots.value) return
  const additions = visibleRecipientIds.value.filter(id => !form.recipients.includes(id))
  form.recipients.push(...additions)
}

function clearRecipientFilters() {
  recipientSearch.value = ''
  currentRole.value = ''
}

function colleagueInitials(name: string) {
  return name.trim().split(/\s+/).slice(0,2).map(part => part[0]?.toLocaleUpperCase() || '').join('') || 'S'
}

function cancelMemo() {
  composing.value = false
  attachments.value = []
  attachmentFeedback.value = ''
}

async function send() {
  if (sending.value) return
  const isNew = composing.value
  if (isNew && !form.recipients.length) return
  const current = openConversation.value
  const currentThread = current?.thread.id
  if (!isNew && !currentThread) return
  const message = (isNew ? form.body : reply.value).trim()
  if (!message && !attachments.value.length) return
  const payload = new FormData()
  if (isNew) {
    for (const recipient of form.recipients) payload.append('recipient',recipient)
    payload.append('subject',form.subject)
  } else {
    if (!currentThread) return
    payload.append('thread',currentThread)
  }
  if (message) payload.append('body',message)
  for (const file of attachments.value) payload.append('attachment',file)
  sending.value = true
  feedback.value = ''
  try {
    const { data } = await client.auth.getSession()
    if (!data.session) throw new Error('Your session has expired.')
    const { ids } = await $fetch<{ ids:string[] }>('/api/memos',{
      method:'POST',body:payload,headers:{ Authorization:'Bearer ' + data.session.access_token },
    })
    const id = ids[0]
    if (!id) throw new Error('Memo could not be sent.')
    if (isNew) {
      Object.assign(form,{ recipients:[],subject:'',body:'' })
      recipientSearch.value = ''
      currentRole.value = ''
      await navigateTo({ path:'/dashboard/memos',query:{ thread:id } })
    } else if (threadId.value === id) {
      reply.value = ''
      if (messagePage.value !== 1) messagePage.value = 1
      else await refreshConversation()
    }
    attachments.value = []
    if (inboxPage.value !== 1) inboxPage.value = 1
    else await refreshInbox({ dedupe:'defer' })
    feedback.value = 'Memo sent.'
  } catch {
    feedback.value = 'The memo could not be sent. Check the recipient and message, then try again.'
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <header class="actions justify-between">
    <h1>Internal memos</h1>
    <UButton color="neutral" type="button" @click="newMemo">New memo</UButton>
  </header>

  <div class="grid grid-cols-[minmax(0,1fr)] gap-4 min-[901px]:grid-cols-[minmax(14rem,1fr)_minmax(0,2.4fr)]">
    <section class="panel stack content-start" aria-label="Memo inbox">
      <h2>Inbox</h2>
      <p v-if="inboxStatus === 'pending' && !inbox">Loading memos…</p>
      <div v-else-if="inboxError" role="alert" class="stack">
        <p>The inbox could not be loaded.</p>
        <button type="button" class="text-left" @click="refreshInbox()">Retry</button>
      </div>
      <p v-else-if="!inbox?.threads.length">No memos yet.</p>
      <ul v-if="inbox?.threads.length" class="stack">
        <li v-for="item in inbox.threads" :key="item.id">
          <NuxtLink class="block rounded-lg border border-line px-3 py-2.5 hover:bg-[#e6eee4]" :class="{ 'bg-[#e6eee4]': item.id === threadId }"
            :to="{ path:'/dashboard/memos',query:{ thread:item.id } }" :aria-current="item.id === threadId ? 'page' : undefined">
            <span class="block break-words">{{ item.subject }}</span>
            <small class="block">{{ item.colleague || 'Staff member' }} · {{ roleLabel(item.colleague_role) }}</small>
            <small class="block">{{ formatDateTime(item.updated_at) }}</small>
            <small v-if="item.unread" class="font-bold">{{ item.unread }} unread</small>
          </NuxtLink>
        </li>
      </ul>
      <nav v-if="inbox?.hasNext || inboxPage > 1" class="actions" aria-label="Inbox pages">
        <button type="button" :disabled="inboxPage <= 1" @click="inboxPage--">Previous</button>
        <button type="button" :disabled="!inbox?.hasNext" @click="inboxPage++">Next</button>
      </nav>
    </section>

    <section class="panel stack content-start" aria-label="Memo conversation">
      <p v-if="feedback" role="status">{{ feedback }}</p>
      <form v-if="composing" class="stack" @submit.prevent="send">
        <h2>New memo</h2>
        <p v-if="directoryLoading">Loading staff directory…</p>
        <div v-else-if="directoryError" role="alert" class="stack">
          <p>{{ directoryError }}</p>
          <button type="button" class="text-left" @click="newMemo">Retry</button>
        </div>
        <template v-else>
          <fieldset class="stack rounded-xl border border-line bg-[#fbfcfa] p-4">
            <legend class="px-1 font-semibold">Recipients</legend>
            <div class="stack">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <p class="text-sm text-[#52645a]">Choose colleagues to receive separate, private memos.</p>
                <div class="actions">
                  <span class="rounded-full bg-[#e6eee4] px-3 py-1 text-sm font-semibold text-brand">
                    {{ form.recipients.length }} selected
                  </span>
                  <button type="button" class="text-sm font-semibold text-brand underline"
                    aria-controls="memo-recipient-picker" :aria-expanded="recipientPickerExpanded"
                    @click="recipientPickerExpanded = !recipientPickerExpanded">
                    {{ recipientPickerExpanded ? 'Hide list' : form.recipients.length ? 'Edit recipients' : 'Choose recipients' }}
                  </button>
                </div>
              </div>
              <div v-if="selectedColleagues.length" class="stack rounded-lg border border-line bg-white p-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <strong class="text-sm">Selected people</strong>
                  <button type="button" class="text-sm text-brand underline" :disabled="sending" @click="form.recipients = []">
                    Clear selection
                  </button>
                </div>
                <ul class="flex max-h-28 flex-wrap gap-2 overflow-y-auto" aria-label="Selected recipients">
                  <li v-for="colleague in selectedColleagues" :key="colleague.id">
                    <span class="inline-flex items-center gap-1 rounded-full border border-line bg-[#f5f6f2] py-1 ps-3 pe-1 text-sm">
                      {{ colleague.name || 'Staff member' }}
                      <button type="button" class="rounded-full px-2 py-0.5 hover:bg-[#e6eee4]"
                        :aria-label="'Remove ' + (colleague.name || 'staff member')"
                        :disabled="sending" @click="removeRecipient(colleague.id)">×</button>
                    </span>
                  </li>
                </ul>
              </div>
              <div id="memo-recipient-picker" v-show="recipientPickerExpanded" class="stack">
                <div class="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(12rem,0.65fr)]">
                  <label class="grid gap-1 text-sm font-semibold">
                    Search colleagues
                    <input v-model="recipientSearch" type="search" maxlength="120"
                      placeholder="Search by name or role" :disabled="directoryLoading || !directory.length">
                  </label>
                  <label class="grid gap-1 text-sm font-semibold">
                    Filter by role
                    <select v-model="currentRole" :disabled="directoryLoading || !directory.length">
                      <option value="">All staff roles</option>
                      <option v-for="role in staffRoles" :key="role" :value="role">{{ roleLabel(role) }}</option>
                    </select>
                  </label>
                </div>
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <p class="text-sm text-[#52645a]" aria-live="polite">
                    {{ recipients.length }} {{ recipients.length === 1 ? 'person' : 'people' }} found
                  </p>
                  <button type="button" class="text-sm text-brand underline"
                    :disabled="sending || !recipients.length || (!allVisibleSelected && visibleUnselectedCount > remainingRecipientSlots)"
                    @click="toggleVisibleRecipients">
                    {{ allVisibleSelected ? 'Clear visible' : 'Select all visible' }}
                  </button>
                </div>
                <p v-if="!allVisibleSelected && visibleUnselectedCount > remainingRecipientSlots && remainingRecipientSlots"
                  class="text-sm text-[#8a4b08]" role="status">
                  {{ remainingRecipientSlots }} slots remain. Narrow the results to select a smaller set.
                </p>
                <p v-if="form.recipients.length >= 100" class="text-sm text-[#8a4b08]" role="status">
                  Recipient limit reached. Remove someone to select another person.
                </p>
                <div v-if="recipients.length" class="grid max-h-72 gap-2 overflow-y-auto pe-1 sm:grid-cols-2">
                  <label v-for="colleague in recipients" :key="colleague.id"
                    class="flex cursor-pointer items-center gap-3 rounded-lg border border-line bg-white p-3 font-normal transition hover:bg-[#f5f6f2]"
                    :class="{ 'border-brand bg-[#edf5f0]': form.recipients.includes(colleague.id) }">
                    <input v-model="form.recipients" type="checkbox" :value="colleague.id"
                      class="mt-0! size-4! w-4! shrink-0 accent-brand"
                      :disabled="sending || (!form.recipients.includes(colleague.id) && !remainingRecipientSlots)">
                    <span class="grid size-10 shrink-0 place-items-center rounded-full bg-[#e6eee4] text-sm font-bold text-brand">
                      {{ colleagueInitials(colleague.name || '') }}
                    </span>
                    <span class="min-w-0 flex-1">
                      <span class="block truncate font-semibold">{{ colleague.name || 'Staff member' }}</span>
                      <span class="block truncate text-sm text-[#52645a]">{{ roleLabel(colleague.role) }}</span>
                    </span>
                    <span v-if="form.recipients.includes(colleague.id)" class="text-xs font-semibold text-brand">Selected</span>
                  </label>
                </div>
                <div v-else-if="directory.length" class="rounded-lg border border-dashed border-line bg-white p-5 text-center">
                  <p class="font-semibold">No colleagues found</p>
                  <p class="mt-1 text-sm text-[#52645a]">Try another search or role filter.</p>
                  <button type="button" class="mt-3 text-sm text-brand underline" @click="clearRecipientFilters">Clear filters</button>
                </div>
                <p v-else-if="!directoryLoading" role="status">No other staff accounts are available.</p>
              </div>
            </div>
          </fieldset>
          <label>Subject <input v-model="form.subject" maxlength="150" required></label>
          <label>Message <textarea v-model="form.body" maxlength="8000" rows="7" /></label>
          <label>Pictures or videos
            <input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
              multiple :disabled="sending || attachments.length >= 5" @change="addAttachments">
            <small>Up to 5 files; 20 MB each, 25 MB total. Pictures are converted to WebP.</small>
          </label>
          <p v-if="attachmentFeedback" role="alert">{{ attachmentFeedback }}</p>
          <ul v-if="attachments.length" class="stack" aria-label="Attachments to send">
            <li v-for="(file,index) in attachments" :key="file.name + file.lastModified + index" class="actions">
              <span class="break-all">{{ file.name }}</span>
              <button type="button" :disabled="sending" @click="removeAttachment(index)">Remove</button>
            </li>
          </ul>
          <div class="actions">
            <button class="button" :disabled="sending || !form.subject.trim() || (!form.body.trim() && !attachments.length) || !form.recipients.length">Send memo</button>
            <button type="button" :disabled="sending" @click="cancelMemo">Cancel</button>
          </div>
        </template>
      </form>
      <p v-else-if="threadId && messageError" role="alert">This conversation could not be opened.</p>
      <p v-else-if="threadId && messageStatus === 'pending' && !openConversation">Loading conversation…</p>
      <template v-else-if="openConversation">
        <h2 class="break-words">{{ openConversation.thread.subject }}</h2>
        <p>{{ openConversation.thread.colleague || 'Staff member' }} · {{ roleLabel(openConversation.thread.colleague_role) }}</p>
        <nav v-if="openConversation.hasNext || messagePage > 1" class="actions" aria-label="Message pages">
          <button type="button" :disabled="!openConversation.hasNext || messageStatus === 'pending'" @click="messagePage++">Older messages</button>
          <button type="button" :disabled="messagePage <= 1 || messageStatus === 'pending'" @click="messagePage--">Newer messages</button>
        </nav>
        <ol class="stack" aria-label="Messages">
          <li v-for="message in openConversation.messages" :key="message.id" class="grid gap-1 border-s-[3px] border-line px-3 py-1">
            <p><strong>{{ message.sender_id === userId ? 'You' : openConversation.thread.colleague || 'Staff member' }}</strong>
              <small> · {{ formatDateTime(message.created_at) }}</small></p>
            <p v-if="message.body" class="whitespace-pre-wrap break-words">{{ message.body }}</p>
            <div v-if="message.attachments.length" class="grid gap-3">
              <template v-for="attachment in message.attachments" :key="attachment.id">
                <a v-if="attachment.media_type === 'image'" :href="attachment.url" target="_blank" rel="noopener noreferrer">
                  <img :src="attachment.url" alt="Picture shared in memo" class="max-h-96 max-w-full rounded-lg object-contain">
                </a>
                <video v-else controls preload="metadata" class="max-h-96 max-w-full rounded-lg">
                  <source :src="attachment.url">
                  Your browser cannot play this video.
                </video>
              </template>
            </div>
          </li>
        </ol>
        <form class="stack" @submit.prevent="send">
          <label>Reply <textarea v-model="reply" maxlength="8000" rows="4" /></label>
          <label>Pictures or videos
            <input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
              multiple :disabled="sending || attachments.length >= 5" @change="addAttachments">
            <small>Up to 5 files; 20 MB each, 25 MB total. Pictures are converted to WebP.</small>
          </label>
          <p v-if="attachmentFeedback" role="alert">{{ attachmentFeedback }}</p>
          <ul v-if="attachments.length" class="stack" aria-label="Attachments to send">
            <li v-for="(file,index) in attachments" :key="file.name + file.lastModified + index" class="actions">
              <span class="break-all">{{ file.name }}</span>
              <button type="button" :disabled="sending" @click="removeAttachment(index)">Remove</button>
            </li>
          </ul>
          <div><button class="button" :disabled="sending || (!reply.trim() && !attachments.length)">Send reply</button></div>
        </form>
      </template>
      <p v-else>Select a memo or start a new conversation.</p>
    </section>
  </div>
</template>
