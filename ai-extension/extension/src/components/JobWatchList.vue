<script setup lang="ts">
import type { JobWatchSummary } from "../composables/useRecentJobs.ts";

defineProps<{ watches: JobWatchSummary[]; busy: boolean }>();
defineEmits<{ stop: [id: number] }>();
</script>

<template>
  <section v-if="watches.length" aria-label="Watched job pages" class="border-t px-3 pt-2 text-sm">
    <h2 class="font-semibold">Watched job pages</h2>
    <ul class="max-h-28 overflow-y-auto">
      <li v-for="watch in watches" :key="watch.id" class="flex items-center gap-2 py-1">
        <a :href="watch.url" target="_blank" rel="noreferrer" class="min-w-0 flex-1 truncate text-blue-700 underline">{{ watch.title }}</a>
        <span v-if="watch.failures >= 3" class="shrink-0 text-red-800">Not working</span>
        <button
          type="button"
          class="btn btn-secondary shrink-0"
          :aria-label="`Stop watching ${watch.title}`"
          :disabled="busy"
          @click="$emit('stop', watch.id)"
        >Stop watching</button>
      </li>
    </ul>
  </section>
</template>
