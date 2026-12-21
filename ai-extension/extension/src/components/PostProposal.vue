<script setup lang="ts">
import { ref } from "vue";
import type { PostProposal, PostRun } from "../composables/usePostProposal.ts";

defineProps<{ proposal?: PostProposal; run?: PostRun; busy: boolean }>();
const emit = defineEmits<{ confirm: [publish: boolean]; discard: [] }>();
const publish = ref(true);
</script>

<template>
  <section v-if="proposal" class="mx-3 mt-2 rounded border border-blue-300 bg-blue-50 p-2 text-sm" aria-labelledby="post-proposal-title">
    <h2 id="post-proposal-title" class="font-semibold">
      {{ proposal.animated ? "Animated post" : "Post with image" }}: {{ proposal.name }}
    </h2>
    <p class="mt-1 text-xs text-slate-600">Nothing has run. Read the prompt below; the pipeline starts only if you press Confirm.</p>
    <!-- Shown as written: it may quote a web page. -->
    <pre class="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap rounded bg-white p-1 text-xs" tabindex="0" aria-label="Prompt">{{ proposal.prompt }}</pre>
    <label v-if="!proposal.animated" class="mt-1 flex items-center gap-1">
      <input v-model="publish" type="checkbox" /> Publish as a draft article
    </label>
    <p v-else class="mt-1 text-xs">Animations are never published.</p>
    <div class="mt-2 flex gap-2">
      <button type="button" class="btn btn-primary" :disabled="busy" @click="emit('confirm', publish)">Confirm</button>
      <button type="button" class="btn btn-secondary" :disabled="busy" @click="emit('discard')">Cancel</button>
    </div>
  </section>
  <p v-else-if="run?.status === 'running'" role="status" class="mx-3 mt-2 rounded bg-blue-50 px-2 py-1 text-sm">
    Generating "{{ run.name }}"<template v-if="run.progress?.label">: step {{ run.progress.index }}/{{ run.progress.total }}, {{ run.progress.label }}<template v-if="run.progress.detail"> ({{ run.progress.detail }})</template></template>
  </p>
</template>
