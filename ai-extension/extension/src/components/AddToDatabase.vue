<script setup lang="ts">
import { ref } from "vue";
import { saveToDatabase } from "../utils/knowledgeApi.ts";
import { threadId } from "../composables/useChat.ts";

const props = defineProps<{ serverUrl: string }>();
const emit = defineEmits<{ close: [] }>();

const text = ref("");
const isSaving = ref(false);
const saved = ref<string | undefined>(undefined);
const error = ref<string | undefined>(undefined);

async function onSave() {
    if (!text.value.trim() || isSaving.value) return;
    isSaving.value = true;
    saved.value = error.value = undefined;
    try {
        saved.value = (await saveToDatabase(props.serverUrl, text.value, threadId)).path;
        text.value = "";
    } catch (failure) {
        error.value = failure instanceof Error ? failure.message : String(failure);
    } finally {
        isSaving.value = false;
    }
}
</script>

<template>
  <form class="space-y-2 px-3 pt-3" aria-label="Add to database" @submit.prevent="onSave">
    <label for="database-text" class="block text-xs font-medium">Markdown text</label>
    <textarea
      id="database-text"
      v-model="text"
      rows="6"
      class="w-full rounded-md border border-slate-300 p-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
    />
    <p v-if="saved" role="status" class="rounded bg-green-100 px-2 py-1 text-sm">Saved as {{ saved }}</p>
    <p v-if="error" role="alert" class="rounded bg-red-100 px-2 py-1 text-sm text-red-800">
      Not saved: {{ error }}
    </p>
    <div class="flex gap-2">
      <button type="submit" class="btn btn-primary" :disabled="isSaving || !text.trim()">
        {{ isSaving ? "Saving…" : "Save" }}
      </button>
      <button type="button" class="btn btn-secondary" @click="emit('close')">Cancel</button>
    </div>
  </form>
</template>
