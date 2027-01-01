<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from "vue";
import { useChat } from "../composables/useChat.ts";
import { grabSelection, grabPageText, grabPageHtml } from "../composables/usePageContext.ts";
import { renderMarkdown } from "../utils/renderMarkdown.ts";
import { buildPageArchive } from "../utils/pageArchive.ts";
import { chooseSaveFolder, getSaveFolder, writeNewFile } from "../utils/saveFolder.ts";
import { useFormFill } from "../composables/useFormFill.ts";
import { useFieldDraft } from "../composables/useFieldDraft.ts";
import AddToDatabase from "./AddToDatabase.vue";
import PostProposal from "./PostProposal.vue";
import { SERVER_URL } from "../utils/serverUrl.ts";
import JobWatchList from "./JobWatchList.vue";
import { useRecentJobs } from "../composables/useRecentJobs.ts";
import { usePostProposal } from "../composables/usePostProposal.ts";

const { messages, sendMessage, pendingContext, isSending } = useChat(SERVER_URL);
const form = useFormFill(SERVER_URL, messages);
const post = usePostProposal(SERVER_URL, messages);
const field = useFieldDraft(SERVER_URL, messages, pendingContext);
const jobs = useRecentJobs(SERVER_URL, messages);
onMounted(jobs.refresh);

// While picking, the focus is here in the panel, so the page does not get the Esc.
function onEscape(event: KeyboardEvent) {
    if (event.key === "Escape" && field.isPicking.value) void field.cancel();
}
onMounted(() => window.addEventListener("keydown", onEscape));
onUnmounted(() => window.removeEventListener("keydown", onEscape));
const showAddToDatabase = ref(false);
const draft = ref("");
const contextError = ref<string | undefined>(undefined);

// Keep the newest message (the current form question) in view.
const messageList = ref<HTMLUListElement>();
watch(
    () => messages.value.length,
    () => messageList.value?.scrollTo?.({ top: messageList.value.scrollHeight }),
    { flush: "post" }
);

async function onSend() {
    if (!draft.value.trim() || isSending.value || form.isBusy.value) return;
    if (field.isPicking.value || field.isBusy.value) return;
    const text = draft.value;
    draft.value = "";
    // While a form is being filled, what the user types answers the current question.
    if (form.current.value) await form.reply(text);
    // With a field draft open, it is an instruction about the draft.
    else if (field.draft.value) await field.reply(text);
    else {
        await sendMessage(text);
        // The agent may have proposed a post; the user starts it with Confirm.
        await post.refresh();
    }
}

async function onUseSelection() {
    contextError.value = undefined;
    try {
        pendingContext.value = await grabSelection();
    } catch (error) {
        contextError.value = error instanceof Error ? error.message : String(error);
    }
}

async function onUsePage() {
    contextError.value = undefined;
    try {
        pendingContext.value = await grabPageText();
    } catch (error) {
        contextError.value = error instanceof Error ? error.message : String(error);
    }
}

const isSaving = ref(false);
const saveNotice = ref<string | undefined>(undefined);

async function onSaveMarkdown() {
    contextError.value = undefined;
    saveNotice.value = undefined;
    isSaving.value = true;
    try {
        // The folder comes first: Chrome opens its picker only right after the click.
        const folder = await getSaveFolder();
        if (!folder) return;
        const { filename, data, failedImages } = await buildPageArchive(await grabPageHtml());
        const written = await writeNewFile(folder, filename, data);
        saveNotice.value = `Saved ${written} to ${folder.name}.`;
        if (failedImages) {
            saveNotice.value += ` ${failedImages} image(s) could not be downloaded and are still linked online.`;
        }
    } catch (error) {
        contextError.value = error instanceof Error ? error.message : String(error);
    } finally {
        isSaving.value = false;
    }
}

async function onChangeFolder() {
    contextError.value = undefined;
    saveNotice.value = undefined;
    try {
        const folder = await chooseSaveFolder();
        if (folder) saveNotice.value = `Pages are now saved to ${folder.name}.`;
    } catch (error) {
        contextError.value = error instanceof Error ? error.message : String(error);
    }
}

function clearContext() {
    pendingContext.value = undefined;
}
</script>

<template>
  <div class="flex h-full flex-col">
    <ul ref="messageList" class="min-h-0 flex-1 space-y-2 overflow-y-auto p-3" aria-live="polite">
      <li v-for="(m, i) in messages" :key="i" :class="m.role === 'user' ? 'text-right' : 'text-left'">
        <span v-if="m.plain" class="inline-block whitespace-pre-line rounded bg-gray-100 px-2 py-1 text-left">{{
          m.text
        }}</span>
        <span
          v-else-if="m.role === 'agent'"
          class="markdown inline-block rounded bg-gray-100 px-2 py-1 text-left"
          v-html="renderMarkdown(m.text)"
        />
        <span v-else class="inline-block rounded bg-blue-100 px-2 py-1">{{ m.text }}</span>
      </li>
    </ul>

    <div v-if="pendingContext" class="mx-3 flex items-center justify-between rounded bg-yellow-100 px-2 py-1 text-sm">
      <span class="truncate">{{ pendingContext.type }}: {{ pendingContext.text }}</span>
      <button
        type="button"
        aria-label="Remove attached context"
        class="btn btn-secondary ml-2 !h-6 w-6 shrink-0 !px-0"
        @click="clearContext"
      >×</button>
    </div>

    <div v-if="contextError" role="alert" class="mx-3 rounded bg-red-100 px-2 py-1 text-sm text-red-800">
      {{ contextError }}
    </div>

    <div v-if="saveNotice" role="status" class="mx-3 rounded bg-yellow-100 px-2 py-1 text-sm">
      {{ saveNotice }}
    </div>

    <PostProposal
      :proposal="post.proposal.value"
      :run="post.run.value"
      :busy="post.isBusy.value"
      @confirm="post.confirm"
      @discard="post.discard"
    />

    <div v-if="form.current.value" role="group" aria-label="Form answer" class="flex gap-2 border-t px-3 pt-3">
      <button
        v-if="form.current.value.answer"
        type="button"
        class="btn btn-primary"
        :disabled="form.isBusy.value"
        @click="form.confirm"
      >Fill in</button>
      <button type="button" class="btn btn-secondary" :disabled="form.isBusy.value" @click="form.skip">Skip</button>
      <button type="button" class="btn btn-secondary" :disabled="form.isBusy.value" @click="form.stop">Stop</button>
    </div>

    <div
      v-if="field.isPicking.value || field.isBusy.value"
      role="status"
      class="flex items-center justify-between gap-2 border-t px-3 pt-3 text-sm"
    >
      <span>{{ field.isPicking.value ? "Click a field on the page, or press Esc." : "Writing a draft…" }}</span>
      <button v-if="!field.draft.value" type="button" class="btn btn-secondary" @click="field.cancel">Cancel</button>
    </div>

    <div v-if="field.draft.value" role="group" aria-label="Field draft" class="flex gap-2 border-t px-3 pt-3">
      <button
        v-if="field.canFill.value"
        type="button"
        class="btn btn-primary"
        :disabled="field.isBusy.value"
        @click="field.fill"
      >Fill in</button>
      <button type="button" class="btn btn-secondary" @click="field.cancel">Cancel</button>
    </div>

    <JobWatchList :watches="jobs.watches.value" :busy="jobs.isBusy.value" @stop="jobs.stopWatch" />

    <div class="flex flex-wrap gap-2 border-t px-3 pt-3">
      <button type="button" aria-label="Use selection" class="btn btn-secondary" @click="onUseSelection">Use selection</button>
      <button type="button" aria-label="Use page" class="btn btn-secondary" @click="onUsePage">Use page</button>
      <button
        type="button"
        aria-label="Save as Markdown"
        :disabled="isSaving"
        class="btn btn-secondary"
        @click="onSaveMarkdown"
      >
        {{ isSaving ? "Saving…" : "Save as Markdown" }}
      </button>
      <button type="button" class="btn btn-secondary" :disabled="isSaving" @click="onChangeFolder">Change folder</button>
      <button
        type="button"
        class="btn btn-secondary"
        :disabled="form.isBusy.value || !!form.current.value || field.isActive.value"
        @click="form.start"
      >Fill form</button>
      <button
        type="button"
        class="btn btn-secondary"
        :disabled="form.isBusy.value || !!form.current.value || field.isActive.value"
        @click="field.start"
      >Help with a field</button>
      <button
        type="button"
        class="btn btn-secondary"
        :aria-expanded="showAddToDatabase"
        @click="showAddToDatabase = !showAddToDatabase"
      >Add to database</button>
      <button type="button" class="btn btn-secondary" :disabled="jobs.isBusy.value" @click="jobs.watchPage">
        {{ jobs.isBusy.value ? "Reading jobs…" : "Get Recent Jobs" }}
      </button>
    </div>

    <AddToDatabase
      v-if="showAddToDatabase"
      :server-url="SERVER_URL"
      @close="showAddToDatabase = false"
    />

    <form class="flex gap-2 p-3" @submit.prevent="onSend">
      <label for="chat-message" class="sr-only">Message</label>
      <input
        id="chat-message"
        v-model="draft"
        type="text"
        aria-label="Message"
        :placeholder="
          form.current.value ? 'Type an answer, or skip / stop' : field.draft.value ? 'Tell me what to change' : 'Type a message'
        "
        class="h-8 min-w-0 flex-1 rounded-md border border-slate-300 px-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
      />
      <button type="submit" aria-label="Send" class="btn btn-primary" :disabled="isSending || form.isBusy.value || field.isPicking.value || field.isBusy.value">Send</button>
    </form>
  </div>
</template>

<style scoped>
.markdown :deep(p) {
  margin: 0.25em 0;
}
.markdown :deep(p:first-child) {
  margin-top: 0;
}
.markdown :deep(p:last-child) {
  margin-bottom: 0;
}
.markdown :deep(ul),
.markdown :deep(ol) {
  margin: 0.25em 0;
  padding-left: 1.25em;
}
.markdown :deep(code) {
  background: rgba(0, 0, 0, 0.08);
  border-radius: 0.2em;
  padding: 0.1em 0.3em;
  font-size: 0.9em;
}
.markdown :deep(pre) {
  background: rgba(0, 0, 0, 0.08);
  border-radius: 0.3em;
  padding: 0.5em;
  overflow-x: auto;
}
.markdown :deep(pre code) {
  background: none;
  padding: 0;
}
.markdown :deep(a) {
  color: #2563eb;
  text-decoration: underline;
}
.markdown :deep(blockquote) {
  margin: 0.25em 0;
  padding-left: 0.75em;
  border-left: 2px solid rgba(0, 0, 0, 0.2);
  color: rgba(0, 0, 0, 0.7);
}
</style>
