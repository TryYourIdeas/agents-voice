<script setup lang="ts">
// One message of the outbox: text, file with preview, metadata and, in the slot, the actions on it.
import { computed } from 'vue'
import { formatSize, STATUS_LABELS, type OutboundMessage } from '../utils/share'

const props = defineProps<{ message: OutboundMessage }>()

const fileUrl = computed(() => `/api/share/${props.message.device}/${props.message.id}/file`)
const kind = computed(() => props.message.file?.mimeType.split('/')[0])
const recipients = computed(() => [...new Set(props.message.deliveries.map((d) => d.recipientName))].join(', '))
</script>

<template>
  <article class="message">
    <p v-if="message.text" class="text">{{ message.text }}</p>
    <template v-if="message.file">
      <img v-if="kind === 'image'" :src="fileUrl" :alt="message.file.name" />
      <video v-else-if="kind === 'video'" :src="fileUrl" :aria-label="message.file.name" controls preload="metadata" />
      <audio v-else-if="kind === 'audio'" :src="fileUrl" :aria-label="message.file.name" controls preload="metadata" />
      <a v-else :href="fileUrl" :download="message.file.name">Download {{ message.file.name }}</a>
      <p class="meta">{{ message.file.name }} · {{ message.file.mimeType }} · {{ formatSize(message.file.size) }}</p>
    </template>
    <p class="meta">
      {{ message.device }} · from {{ message.queuedFrom }} · {{ new Date(message.queuedAt).toLocaleString() }} ·
      {{ STATUS_LABELS[message.status] }}
    </p>
    <p v-if="recipients" class="meta">To: {{ recipients }}</p>
    <slot />
  </article>
</template>

<style scoped>
.message { padding: 1rem 1.15rem; background: #1a1a23; border: 1px solid #2a2a36; border-radius: 12px; }
.text { margin: 0 0 0.6rem; white-space: pre-wrap; overflow-wrap: anywhere; }
.meta { margin: 0.35rem 0 0; color: #9a9ab0; font-size: 0.85rem; overflow-wrap: anywhere; }
img, video { display: block; max-width: 100%; max-height: 320px; border-radius: 8px; }
audio { width: 100%; }
a { color: #8ab4ff; }
</style>
