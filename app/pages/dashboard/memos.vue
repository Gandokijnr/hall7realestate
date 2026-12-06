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
const form = reactive({ recipient:'',subject:'',body:'' })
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
const selectedRecipient = computed(() => directory.value.find(colleague => colleague.id === form.recipient))
watch(recipients, (matches) => {
  if (form.recipient && !matches.some(colleague => colleague.id === form.recipient)) form.recipient = ''
})
watch(threadId, () => {
  messagePage.value = 1
  composing.value = false
  reply.value = ''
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

async function send() {
  if (sending.value) return
  const isNew = composing.value
  if (isNew && !selectedRecipient.value) return
  const current = openConversation.value
  if (!isNew && !current) return
  const body = isNew ? { ...form } : { thread:current?.thread.id,body:reply.value }
  sending.value = true
  feedback.value = ''
  try {
    const { id } = await request<{ id:string }>('/api/memos',{ method:'POST',body })
    if (isNew) {
      Object.assign(form,{ recipient:'',subject:'',body:'' })
      recipientSearch.value = ''
      currentRole.value = ''
      await navigateTo({ path:'/dashboard/memos',query:{ thread:id } })
    } else if (threadId.value === id) {
      reply.value = ''
      if (messagePage.value !== 1) messagePage.value = 1
      else await refreshConversation()
    }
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

  <div class="memo-workspace">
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
          <NuxtLink class="memo-inbox-link" :class="{ 'memo-selected':item.id === threadId }"
            :to="{ path:'/dashboard/memos',query:{ thread:item.id } }" :aria-current="item.id === threadId ? 'page' : undefined">
            <span class="block break-words">{{ item.subject }}</span>
            <small class="block">{{ item.colleague || 'Staff member' }} · {{ roleLabel(item.colleague_role) }}</small>
            <small class="block">{{ formatDateTime(item.updated_at) }}</small>
            <small v-if="item.unread" class="memo-unread">{{ item.unread }} unread</small>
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
          <label>Search colleagues
            <input v-model="recipientSearch" type="search" maxlength="120" placeholder="Name or role">
          </label>
          <label>Filter by role
            <select v-model="currentRole">
              <option value="">All staff roles</option>
              <option v-for="role in staffRoles" :key="role" :value="role">{{ roleLabel(role) }}</option>
            </select>
          </label>
          <label>Recipient
            <select v-model="form.recipient" required :disabled="!recipients.length">
              <option disabled value="">Choose a colleague</option>
              <option v-for="colleague in recipients" :key="colleague.id" :value="colleague.id">
                {{ colleague.name || 'Staff member' }} · {{ roleLabel(colleague.role) }}
              </option>
            </select>
          </label>
          <p v-if="!recipients.length" role="status">
            {{ directory.length ? 'No colleagues match your search.' : 'No other staff accounts are available.' }}
          </p>
          <label>Subject <input v-model="form.subject" maxlength="150" required></label>
          <label>Message <textarea v-model="form.body" maxlength="8000" rows="7" required /></label>
          <div class="actions">
            <button class="button" :disabled="sending || !form.subject.trim() || !form.body.trim() || !selectedRecipient">Send memo</button>
            <button type="button" @click="composing = false">Cancel</button>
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
          <li v-for="message in openConversation.messages" :key="message.id" class="memo-message">
            <p><strong>{{ message.sender_id === userId ? 'You' : openConversation.thread.colleague || 'Staff member' }}</strong>
              <small> · {{ formatDateTime(message.created_at) }}</small></p>
            <p class="whitespace-pre-wrap break-words">{{ message.body }}</p>
          </li>
        </ol>
        <form class="stack" @submit.prevent="send">
          <label>Reply <textarea v-model="reply" maxlength="8000" rows="4" required /></label>
          <div><button class="button" :disabled="sending || !reply.trim()">Send reply</button></div>
        </form>
      </template>
      <p v-else>Select a memo or start a new conversation.</p>
    </section>
  </div>
</template>

<style scoped>
.memo-workspace { display:grid; grid-template-columns:minmax(14rem, 1fr) minmax(0, 2.4fr); gap:1rem; }
.memo-inbox-link { display:block; padding:.65rem .8rem; border:1px solid var(--line); border-radius:.45rem; }
.memo-inbox-link:hover, .memo-selected { background:#e6eee4; }
.memo-unread { font-weight:700; }
.memo-message { border-left:3px solid var(--line); padding:.25rem .75rem; display:grid; gap:.25rem; }
@media (max-width: 900px) { .memo-workspace { grid-template-columns:minmax(0, 1fr); } }
</style>
