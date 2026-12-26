<script setup lang="ts">
// Send message to multiple channels: messages -> recipients -> confirm -> result.
// The list is read in the browser only: the server routes refuse a server-side render, which has no Host.
import { computed, onMounted, onUnmounted, ref } from 'vue'
import RecipientPicker from '../components/RecipientPicker.vue'
import SharedMessage from '../components/SharedMessage.vue'
import { latestDeliveries, resultLabel, type OutboundMessage, type Recipient } from '../utils/share'

const POLL_MS = 2000

const step = ref<'list' | 'recipients' | 'confirm' | 'result'>('list')
const messages = ref<OutboundMessage[]>()
const currentId = ref('')
const chats = ref<Recipient[]>()
const selected = ref<string[]>([])
const discarding = ref('')
const busy = ref(false)
const actionError = ref('')
const listError = ref('')

const current = computed(() => messages.value?.find((m) => m.id === currentId.value))
// A text message that partly failed has no other list, so it stays here to be sent again.
const pending = computed(() => (messages.value ?? []).filter((m) => m.status === 'pending' || (!m.file && m.status !== 'sent')))
const shared = computed(() => (messages.value ?? []).filter((m) => m.file))
const wasSent = (m: OutboundMessage) => m.deliveries.some((d) => d.result === 'sent')

const chosen = computed(() => selected.value.map((id) => chats.value?.find((c) => c.id === id)).filter((c) => !!c))
/** The latest delivery of each selected recipient. */
const results = computed(() => selected.value
  .map((id) => current.value?.deliveries.filter((d) => d.recipientId === id).at(-1))
  .filter((d) => !!d))
const unsent = computed(() => results.value.filter((d) => d.result !== 'sent').map((d) => d.recipientId))
const unsentOf = (m: OutboundMessage) => latestDeliveries(m).filter((d) => d.result !== 'sent').map((d) => d.recipientId)

const messageOf = (err: any) => err?.data?.error || err?.data?.statusMessage || 'The request failed.'

let timer: ReturnType<typeof setTimeout> | undefined
let closed = false

async function refresh() {
  clearTimeout(timer)
  try {
    messages.value = await $fetch<OutboundMessage[]>('/api/share')
    listError.value = ''
  } catch (err) {
    listError.value = messageOf(err)
  }
  clearTimeout(timer)
  if (!closed && messages.value?.some((m) => m.status === 'sending')) timer = setTimeout(refresh, POLL_MS)
}
onMounted(refresh)
onUnmounted(() => { closed = true; clearTimeout(timer) })

async function choose(message: OutboundMessage, preselected: string[] = []) {
  actionError.value = ''
  currentId.value = message.id
  chats.value = undefined
  selected.value = []
  step.value = 'recipients'
  try {
    const found = await $fetch<Recipient[]>(`/api/share/recipients/${message.device}`)
    if (currentId.value !== message.id) return
    chats.value = found
    selected.value = preselected.filter((id) => found.some((c) => c.id === id))
  } catch (err) {
    actionError.value = messageOf(err)
  }
}

async function post(message: OutboundMessage, action: 'send' | 'discard', body?: object): Promise<boolean> {
  busy.value = true
  actionError.value = ''
  try {
    await $fetch(`/api/share/${message.device}/${message.id}/${action}`, { method: 'POST', ...(body ? { body } : {}) })
    await refresh()
    return true
  } catch (err) {
    actionError.value = messageOf(err)
    await refresh() // the refusal can be about a state this page does not have yet
    return false
  } finally {
    busy.value = false
  }
}

async function send(recipientIds: string[]) {
  if (busy.value || !current.value) return
  if (await post(current.value, 'send', { recipientIds, seen: current.value.deliveries.length })) step.value = 'result'
}

async function discard(message: OutboundMessage) {
  if (await post(message, 'discard')) discarding.value = ''
}

function toList() {
  actionError.value = ''
  step.value = 'list'
  refresh()
}
</script>

<template>
  <main class="share">
    <p><NuxtLink to="/">← Home</NuxtLink></p>
    <h1>Send message to multiple channels</h1>
    <p v-if="actionError || listError" class="error" role="alert">{{ actionError || listError }}</p>

    <template v-if="step === 'list' || !current">
      <p v-if="!messages && !listError">Loading…</p>
      <template v-if="messages">
        <section aria-labelledby="pending-title">
          <h2 id="pending-title">Pending messages</h2>
          <p v-if="!pending.length">No pending messages.</p>
          <SharedMessage v-for="m in pending" :key="m.id" :message="m">
            <div class="actions">
              <template v-if="discarding === m.id">
                <span>Discard this message?</span>
                <button type="button" class="danger" :disabled="busy" @click="discard(m)">Confirm discard</button>
                <button type="button" @click="discarding = ''">Keep</button>
              </template>
              <template v-else-if="m.status !== 'sending'">
                <button type="button" class="primary" @click="choose(m)">Select</button>
                <button v-if="!wasSent(m)" type="button" @click="discarding = m.id">Discard</button>
                <button v-if="m.status === 'partly_failed'" type="button" @click="choose(m, unsentOf(m))">Send again to failed</button>
              </template>
            </div>
          </SharedMessage>
        </section>
        <section aria-labelledby="shared-title">
          <h2 id="shared-title">Shared files</h2>
          <p v-if="!shared.length">No shared files.</p>
          <SharedMessage v-for="m in shared" :key="m.id" :message="m">
            <div v-if="m.deliveries.length && m.status !== 'sending'" class="actions">
              <button type="button" @click="choose(m)">Send again</button>
              <button v-if="m.status === 'partly_failed'" type="button" @click="choose(m, unsentOf(m))">Send again to failed</button>
            </div>
          </SharedMessage>
        </section>
      </template>
    </template>

    <template v-else-if="step === 'recipients'">
      <h2>Recipients</h2>
      <SharedMessage :message="current" />
      <RecipientPicker v-if="chats" v-model="selected" :chats="chats" />
      <p v-else-if="!actionError">Loading chats…</p>
      <div class="actions">
        <button type="button" @click="toList">Back</button>
        <button type="button" class="primary" :disabled="!chosen.length" @click="actionError = ''; step = 'confirm'">Continue</button>
      </div>
    </template>

    <template v-else-if="step === 'confirm'">
      <h2>Confirm</h2>
      <SharedMessage :message="current" />
      <p>{{ chosen.length }} {{ chosen.length === 1 ? 'recipient' : 'recipients' }}</p>
      <ul class="chips">
        <li v-for="c in chosen" :key="c.id">{{ c.name }}</li>
      </ul>
      <div class="actions">
        <button type="button" :disabled="busy" @click="step = 'recipients'">Back</button>
        <button type="button" class="primary" :disabled="busy" @click="send(selected)">Send</button>
      </div>
    </template>

    <template v-else>
      <h2>Result</h2>
      <ul class="results" aria-live="polite">
        <li v-for="d in results" :key="d.recipientId" :class="d.result">
          {{ d.recipientName }} — {{ resultLabel(d) }}
        </li>
      </ul>
      <div class="actions">
        <button v-if="current.status !== 'sending' && unsent.length" type="button" class="primary" :disabled="busy" @click="send(unsent)">
          Send again to failed
        </button>
        <button type="button" @click="toList">Back to messages</button>
      </div>
    </template>
  </main>
</template>

<style scoped>
.share { max-width: 640px; margin: 2rem auto; padding: 0 1rem 2rem; }
h1 { font-size: 1.6rem; }
h2 { font-size: 1.15rem; margin: 1.5rem 0 0.75rem; }
a { color: #8ab4ff; }
section { display: grid; gap: 0.9rem; }
section h2 { margin-bottom: 0; }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; margin-top: 0.9rem; }
button { padding: 0.5rem 1rem; background: #1e1e2a; color: #eaeaea; border: 1px solid #2a2a36; border-radius: 8px; cursor: pointer; }
button:hover:not(:disabled), button:focus-visible { border-color: #4a6fb5; }
button:disabled { opacity: 0.45; cursor: default; }
button.primary { background: #8ab4ff; border-color: #8ab4ff; color: #0d0d12; font-weight: 600; }
button.danger { border-color: #ff9a9a; color: #ff9a9a; }
.chips { display: flex; flex-wrap: wrap; gap: 0.5rem; padding: 0; list-style: none; }
.chips li { padding: 0.3rem 0.75rem; background: #1a1a23; border: 1px solid #2a2a36; border-radius: 999px; }
.results { padding: 0; list-style: none; display: grid; gap: 0.4rem; }
.results li { padding: 0.55rem 0.8rem; background: #1a1a23; border: 1px solid #2a2a36; border-radius: 8px; overflow-wrap: anywhere; }
.results .failed { border-color: #ff9a9a; }
.error { color: #ff9a9a; }
</style>
