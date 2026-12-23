import { computed, ref, type Ref } from "vue";
import type { ChatMessage } from "./useChat.ts";
import { threadId } from "./useChat.ts";
import { toFills, type FormQuestion } from "./useFormFill.ts";
import {
    activeTabId, cancelTabPick, fillTabFields, pickTabField, readFieldIdentity, scanPickedField, type PageContext,
} from "./usePageContext.ts";
import { logPanelExchange, postJson } from "../utils/knowledgeApi.ts";
import type { FormField } from "../utils/formScan.ts";

/** The server's proposed answer for the picked field. */
export interface FieldDraft {
    question: string;
    kind: FormQuestion["kind"];
    fieldIds: string[];
    options: string[];
    draft: string[] | null;
    missing: string[];
    sources: string[];
    tooLong: boolean;
}

interface Picked {
    tabId: number;
    page: { url: string; title: string; html: string; selectedId: string; fields: FormField[] };
    instructions: string[];
    /** What the field asked when it was picked. */
    identity: string;
}

/**
 * Helps with the one field the user clicks on the page: the agent writes a
 * draft, typed messages change it, and only "Fill in" writes it to the page.
 */
export function useFieldDraft(serverUrl: string, messages: Ref<ChatMessage[]>, context: Ref<PageContext | undefined>) {
    const draft = ref<FieldDraft | undefined>(undefined);
    const isPicking = ref(false);
    const isBusy = ref(false);
    const isFilling = ref(false);
    let picked: Picked | undefined;
    let pickTab = 0;
    // Raised on cancel, so a pick or a draft that ends late is ignored.
    let run = 0;

    const isActive = computed(() => isPicking.value || isBusy.value || !!draft.value);
    const canFill = computed(() => !!draft.value?.draft && !draft.value.tooLong);
    const say = (text: string) => messages.value.push({ role: "agent", text, plain: true });
    const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

    function show(result: FieldDraft, current?: string) {
        const field = picked!.page.fields.find((f) => f.id === picked!.page.selectedId);
        const lines = [`Field: ${result.question}`];
        if (current) lines.push(`Current text: ${current}`);
        if (result.draft) {
            const text = result.draft.join(", ");
            const count = field?.maxLength ? ` (${text.length} of ${field.maxLength} characters)` : "";
            lines.push(`Draft${count}:\n${text}`);
        } else {
            lines.push("I can't write this yet.");
        }
        if (result.draft && result.sources.length) lines.push(`Sources: ${result.sources.join(", ")}`);
        if (result.missing.length) lines.push(`Missing: ${result.missing.join(", ")}`);
        if (result.tooLong) lines.push("This is longer than the field allows. Ask me to shorten it.");
        say(lines.join("\n"));
    }

    function request(instructions: string[]) {
        return postJson<FieldDraft>(`${serverUrl}/api/forms/draft`, {
            ...picked!.page,
            context: context.value,
            previousDraft: draft.value?.draft?.join(", "),
            instructions,
            threadId,
        });
    }

    function close() {
        picked = undefined;
        draft.value = undefined;
    }

    async function start() {
        if (isActive.value) return;
        const mine = ++run;
        isPicking.value = true;
        try {
            pickTab = await activeTabId();
            const found = await pickTabField(pickTab);
            if (mine !== run) return;
            if (!found) {
                say("No field was picked.");
                return;
            }
            isPicking.value = false;
            isBusy.value = true;
            const { url, title, html, fields, selected } = await scanPickedField(pickTab);
            if (mine !== run) return;
            if (!selected) {
                say("I can't help with that kind of field.");
                return;
            }
            const group = fields.filter((field) => selected.group.includes(field.id));
            const identity = await readFieldIdentity(pickTab, selected.group);
            if (mine !== run) return;
            const page = { url, title, html, selectedId: selected.id, fields: group };
            picked = { tabId: pickTab, page, instructions: [], identity };
            const result = await request([]);
            if (mine !== run) return;
            show(result, group.find((field) => field.id === selected.id)?.value);
            draft.value = result;
        } catch (error) {
            if (mine !== run) return;
            say(`${isPicking.value ? "Could not pick a field" : "Could not write a draft"}: ${reason(error)}`);
            close();
        } finally {
            if (mine === run) {
                isPicking.value = false;
                isBusy.value = false;
            }
        }
    }

    /** Shows what the user did, then records it with the agent's response to it. */
    async function exchange(userMessage: string, act: () => void | Promise<void>) {
        messages.value.push({ role: "user", text: userMessage });
        const from = messages.value.length;
        await act();
        const reply = messages.value.slice(from).map((message) => message.text).join("\n\n");
        logPanelExchange(serverUrl, userMessage, reply);
    }

    async function cancel() {
        if (isFilling.value) return;
        if (isPicking.value) {
            run++;
            isPicking.value = false;
            say("Cancelled.");
            // The page may be gone already; there is then nothing to stop.
            await cancelTabPick(pickTab).catch(() => {});
            return;
        }
        if (!draft.value && !isBusy.value) return;
        run++;
        isBusy.value = false;
        await exchange("Cancel", () => {
            close();
            say("Cancelled. The page was not changed.");
        });
    }

    async function fill() {
        if (!canFill.value || isBusy.value) return;
        await exchange("Fill in", async () => {
            const fills = toFills(draft.value!, draft.value!.draft!);
            if (!fills.length) {
                say("There is nothing to tick. If the box is ticked, untick it on the page.");
                close();
                return;
            }
            isBusy.value = true;
            isFilling.value = true;
            try {
                const { tabId, page, identity } = picked!;
                const ids = page.fields.map((field) => field.id);
                // The page may have put another question in the same element since the pick.
                const moved = (await readFieldIdentity(tabId, ids)) !== identity;
                if (moved || (await fillTabFields(tabId, fills)).length) {
                    say("I couldn't fill that field. Please fill it in on the page.");
                    return;
                }
                say("Filled. Review the form before you submit it.");
                close();
            } catch (error) {
                say(`I couldn't fill that field: ${reason(error)}`);
            } finally {
                isBusy.value = false;
                isFilling.value = false;
            }
        });
    }

    /** What the user types while a draft is open: a command, or an instruction for the next draft. */
    async function reply(text: string) {
        if (!draft.value || isBusy.value) return;
        const typed = text.trim();
        if (/^cancel$/i.test(typed)) return cancel();
        if (canFill.value && /^(ok|okay|yes|confirm|fill in)$/i.test(typed)) return fill();
        messages.value.push({ role: "user", text: typed });
        const mine = ++run;
        isBusy.value = true;
        try {
            const instructions = [...picked!.instructions, typed];
            const result = await request(instructions);
            if (mine !== run) return;
            picked!.instructions = instructions;
            show(result);
            // A change that cannot be written must not throw away the draft there is.
            if (!result.draft && draft.value.draft) say("The earlier draft is still here.");
            else draft.value = result;
        } catch (error) {
            if (mine !== run) return;
            say(`Could not write a draft: ${reason(error)}`);
        } finally {
            if (mine === run) isBusy.value = false;
        }
    }

    return { draft, isPicking, isBusy, isActive, canFill, start, cancel, fill, reply };
}
