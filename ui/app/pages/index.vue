<script setup lang="ts">
useHead({ title: 'Generate posts' })
const { run, error, running, start, resume } = useRun()
</script>

<template>
  <main class="mx-auto grid max-w-6xl gap-10 p-6 lg:grid-cols-2">
    <div>
      <h1 class="mb-6 text-2xl font-bold">Generate a post or tip</h1>
      <PromptForm :disabled="running" :error="error" @submit="start" @resume="resume" />
    </div>
    <div>
      <RunProgress v-if="run" :run="run" />
      <p v-else class="text-slate-500">Start a generation to see its progress here.</p>
    </div>
  </main>
</template>
