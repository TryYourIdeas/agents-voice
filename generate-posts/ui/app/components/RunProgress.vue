<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { TYPES, computeSteps } from '#shared/pipeline'
import type { RunView } from '../composables/useRun'

const props = defineProps<{ run: RunView }>()

const steps = computed(() => computeSteps(props.run.type, props.run.options, props.run.lines, props.run.status))
const outputUrl = (dir: string, file: string) =>
  `/api/outputs/${props.run.type}/${encodeURIComponent(dir)}/${encodeURIComponent(file)}`
const isImage = (f: string) => /\.(png|jpe?g)$/i.test(f)
const isVideo = (f: string) => /\.mp4$/i.test(f)
const withFiles = computed(() => props.run.outputs.filter((o) => o.files.length))
const logEl = ref<HTMLElement | null>(null)

const statusText = computed(
  () => ({ idle: 'Idle', running: 'Running…', succeeded: 'Finished', failed: 'Failed' })[props.run.status],
)
const marks = { pending: '○', active: '◐', done: '✓', failed: '✗' }

watch(
  () => props.run.lines.length,
  async () => {
    await nextTick()
    if (logEl.value) logEl.value.scrollTop = logEl.value.scrollHeight
  },
)
</script>

<template>
  <section aria-label="Run progress" class="space-y-4">
    <h2 class="text-lg font-semibold">
      {{ TYPES[run.type].label }}: {{ run.resumed ? 'resumed ' : '' }}{{ run.name }}
      <span
        role="status"
        class="ml-2 rounded-full px-2 py-0.5 text-xs"
        :class="{
          'bg-indigo-100 text-indigo-700': run.status === 'running',
          'bg-green-100 text-green-700': run.status === 'succeeded',
          'bg-red-100 text-red-700': run.status === 'failed',
        }"
        >{{ statusText }}</span
      >
    </h2>

    <ol class="space-y-1">
      <li v-for="s in steps" :key="s.id" class="flex items-center gap-2 text-sm" :data-state="s.state">
        <span
          aria-hidden="true"
          :class="{
            'text-slate-400': s.state === 'pending',
            'animate-pulse text-indigo-600': s.state === 'active',
            'text-green-600': s.state === 'done',
            'text-red-600': s.state === 'failed',
          }"
          >{{ marks[s.state] }}</span
        >
        <span :class="s.state === 'pending' ? 'text-slate-400' : ''">{{ s.label }}</span>
        <span v-if="s.detail" class="text-xs text-slate-500">{{ s.detail }}</span>
        <span class="sr-only">({{ s.state }})</span>
      </li>
    </ol>

    <pre
      ref="logEl"
      class="max-h-72 overflow-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100"
      aria-label="Script output"
      >{{ run.lines.join('\n') }}</pre
    >

    <div v-if="run.status !== 'running' && withFiles.length" class="space-y-4">
      <div v-for="o in withFiles" :key="o.dir" class="space-y-3">
        <h3 class="font-medium">Output files: {{ o.dir }}</h3>
        <ul class="list-inside list-disc text-sm">
          <li v-for="f in o.files" :key="f">
            <a :href="outputUrl(o.dir, f)" target="_blank" class="text-indigo-600 underline">{{ f }}</a>
          </li>
        </ul>
        <img
          v-for="f in o.files.filter(isImage)"
          :key="f"
          :src="outputUrl(o.dir, f)"
          :alt="`Generated image ${f}`"
          class="max-w-sm rounded-lg border"
        />
        <video v-for="f in o.files.filter(isVideo)" :key="f" :src="outputUrl(o.dir, f)" controls class="max-w-md rounded-lg border" />
      </div>
    </div>
  </section>
</template>
