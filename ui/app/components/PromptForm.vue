<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { PROMPT_TYPES, TYPES, slugifyName, type PromptType, type RunOptions } from '#shared/pipeline'

const props = defineProps<{ disabled?: boolean; error?: string }>()
const emit = defineEmits<{
  submit: [payload: { type: PromptType; name: string; prompt: string; options: RunOptions }]
  resume: [payload: { type: PromptType; options: RunOptions }]
}>()

const type = ref<PromptType>('post-image')
const name = ref('')
const prompt = ref('')
const noPost = ref(false)
const imageOnly = ref(false)
const queued = ref<string[]>([])
const interrupted = ref<string[]>([])

const def = computed(() => TYPES[type.value])
const slug = computed(() => slugifyName(name.value))
const canRun = computed(() => interrupted.value.length > 0 || queued.value.length > 0)
const valid = computed(() => !!slug.value && !!prompt.value.trim())

async function refreshQueue(t: PromptType) {
    const q = await $fetch<{ pending: string[]; interrupted: string[] }>('/api/queue', { query: { type: t } }).catch(
      () => ({ pending: [], interrupted: [] }),
    )
    queued.value = q.pending
    interrupted.value = q.interrupted
}

watch(
  type,
  (t) => {
    refreshQueue(t)
    if (!TYPES[t].supportsNoPost) noPost.value = false
    if (!TYPES[t].supportsImageOnly) imageOnly.value = false
  },
  { immediate: true },
)
watch(imageOnly, (v) => v && (noPost.value = false))

// Refresh the lists when a run ends, since it moves files between the folders
watch(
  () => props.disabled,
  (now, before) => {
    if (before && !now) refreshQueue(type.value)
  },
)

function resume() {
  if (props.disabled) return
  emit('resume', { type: type.value, options: { noPost: noPost.value, imageOnly: imageOnly.value } })
}

function submit() {
  if (!valid.value || props.disabled) return
  emit('submit', {
    type: type.value,
    name: slug.value,
    prompt: prompt.value,
    options: { noPost: noPost.value, imageOnly: imageOnly.value },
  })
}
</script>

<template>
  <form class="space-y-5" @submit.prevent="submit">
    <fieldset>
      <legend class="mb-2 text-sm font-medium text-slate-700">Type</legend>
      <div class="flex flex-wrap gap-2">
        <label
          v-for="t in PROMPT_TYPES"
          :key="t"
          class="relative cursor-pointer rounded-lg border px-4 py-2 text-sm has-[:checked]:border-indigo-600 has-[:checked]:bg-indigo-50 has-[:checked]:text-indigo-700 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-indigo-500"
        >
          <input v-model="type" type="radio" name="type" :value="t" class="absolute inset-0 cursor-pointer opacity-0" />
          {{ TYPES[t].label }}
        </label>
      </div>
    </fieldset>

    <div>
      <label for="prompt-name" class="mb-1 block text-sm font-medium text-slate-700">Prompt name</label>
      <input
        id="prompt-name"
        v-model="name"
        type="text"
        class="w-full rounded-lg border border-slate-300 px-3 py-2"
        placeholder="e.g. building safer AIs"
      />
      <p v-if="slug" class="mt-1 text-xs text-slate-500">
        Saved as <code>{{ def.promptsDir }}/pending/{{ slug }}.md</code>
      </p>
    </div>

    <div>
      <label for="prompt-text" class="mb-1 block text-sm font-medium text-slate-700">Prompt</label>
      <textarea
        id="prompt-text"
        v-model="prompt"
        rows="10"
        class="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
        placeholder="Describe the topic, angle and any links to use..."
      />
    </div>

    <fieldset v-if="def.supportsNoPost || def.supportsImageOnly">
      <legend class="mb-2 text-sm font-medium text-slate-700">Options</legend>
      <label v-if="def.supportsNoPost" class="flex items-center gap-2 text-sm">
        <input v-model="noPost" type="checkbox" :disabled="imageOnly" />
        Don't publish (<code>--no-post</code>)
      </label>
      <label v-if="def.supportsImageOnly" class="mt-1 flex items-center gap-2 text-sm">
        <input v-model="imageOnly" type="checkbox" />
        Image only, skip the text pipeline (<code>--image-only</code>)
      </label>
    </fieldset>
    <p v-else class="text-sm text-slate-500">This type has no options: it never publishes.</p>

    <p v-if="interrupted.length" class="rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-800">
      Interrupted, not finished: {{ interrupted.join(', ') }}
    </p>
    <p v-if="queued.length" role="status" class="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
      {{ queued.length }} other prompt(s) already queued will also be processed in this run: {{ queued.join(', ') }}
    </p>
    <p v-if="error" role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{{ error }}</p>

    <div class="flex flex-wrap items-center gap-3">
      <button
        type="submit"
        :disabled="!valid || disabled"
        class="rounded-lg bg-indigo-600 px-5 py-2 font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        Generate
      </button>
      <button
        type="button"
        :disabled="disabled || !canRun"
        class="rounded-lg border border-sky-600 px-5 py-2 font-medium text-sky-800 disabled:cursor-not-allowed disabled:border-slate-300 disabled:text-slate-400"
        @click="resume"
      >
        {{ interrupted.length || !queued.length ? 'Resume interrupted' : 'Run queued prompts' }}
      </button>
      <span v-if="!canRun" class="text-sm text-slate-500">Nothing interrupted or queued for this type.</span>
    </div>
  </form>
</template>
