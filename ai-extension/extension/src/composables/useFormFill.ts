import { ref, type Ref } from "vue";
import { threadId, type ChatMessage } from "./useChat.ts";
import { fillTabFields, scanActiveForm, type TabForm } from "./usePageContext.ts";
import { postJson, saveToDatabase } from "../utils/knowledgeApi.ts";
import type { FieldFill } from "../utils/formFill.ts";

export interface FormQuestion {
    question: string;
    kind: "text" | "select" | "radio" | "checkbox";
    fieldIds: string[];
    options: string[];
    answer: string[] | null;
    source: string | null;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The options the typed text names, the text itself for free questions, or null. */
function parseReply(question: FormQuestion, text: string): string[] | null {
    const { options } = question;
    if (!options.length) return [text];
    const find = (value: string) => options.find((option) => same(option, value));
    const whole = find(text);
    if (whole) return [whole];
    if (question.kind !== "checkbox" || question.fieldIds.length < 2) return null;
    const parts = text.split(/[,;\n]/).filter((part) => part.trim()).map(find);
    return parts.length && parts.every(Boolean) ? (parts as string[]) : null;
}

/** Which fields to set so the form holds `answer`. */
function toFills({ kind, fieldIds, options }: FormQuestion, answer: string[]): FieldFill[] {
    // A lone checkbox is a yes/no question: "No" leaves it unticked.
    if (kind === "checkbox" && fieldIds.length === 1) {
        return same(answer[0], "yes") ? [{ fieldId: fieldIds[0], value: answer[0] }] : [];
    }
    if (kind === "radio" || kind === "checkbox") {
        return answer.map((value) => ({ fieldId: fieldIds[options.indexOf(value)], value }));
    }
    return [{ fieldId: fieldIds[0], value: answer[0] }];
}

/**
 * Fills the form of the active tab as a chat: one question at a time, nothing
 * is written to the page until the user confirms or types the answer.
 */
export function useFormFill(serverUrl: string, messages: Ref<ChatMessage[]>) {
    const current = ref<FormQuestion | undefined>(undefined);
    const isBusy = ref(false);
    let questions: FormQuestion[] = [];
    let position = 0;
    let tabId = 0;
    let filled = 0;

    const say = (text: string) => messages.value.push({ role: "agent", text, plain: true });
    const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

    function ask() {
        current.value = questions[position];
        if (!current.value) {
            say(`Done: filled ${filled} of ${questions.length}. Review the form before you submit it.`);
            return;
        }
        const { question, options, answer, source } = current.value;
        const lines = [`Question ${position + 1} of ${questions.length}: ${question}`];
        if (options.length) lines.push(`Options: ${options.join(" | ")}`);
        if (answer) {
            lines.push(`Proposed answer: ${answer.join(", ")}${source ? ` (from ${source})` : ""}`);
            lines.push("Press Fill in, or type a different answer.");
        } else {
            lines.push("I couldn't find an answer. Type it, or skip.");
        }
        say(lines.join("\n"));
    }

    function next() {
        position++;
        ask();
    }

    async function start() {
        if (isBusy.value) return;
        isBusy.value = true;
        current.value = undefined;
        try {
            say("Reading the form…");
            const { tabId: scanned, url, title, html, fields }: TabForm = await scanActiveForm();
            if (!fields.length) {
                say("I found no empty form fields on this page.");
                return;
            }
            const result = await postJson<{ questions: FormQuestion[]; truncated: boolean }>(
                `${serverUrl}/api/forms/analyze`,
                { url, title, html, fields, threadId }
            );
            if (result.truncated) say("This page is very long, so I only read the first part of it.");
            if (!result.questions.length) {
                say("I found no form questions on this page.");
                return;
            }
            [questions, position, tabId, filled] = [result.questions, 0, scanned, 0];
            ask();
        } catch (error) {
            say(`Could not read the form: ${reason(error)}`);
        } finally {
            isBusy.value = false;
        }
    }

    async function fill(question: FormQuestion, answer: string[]): Promise<boolean> {
        isBusy.value = true;
        try {
            const fills = toFills(question, answer);
            const failed = fills.length ? await fillTabFields(tabId, fills) : [];
            if (!failed.length) {
                filled++;
                return true;
            }
            say("I couldn't fill that field. Please fill it in on the page.");
        } catch (error) {
            say(`I couldn't fill that field: ${reason(error)}`);
        } finally {
            isBusy.value = false;
        }
        return false;
    }

    // Runs in the background: naming the note takes the model a while.
    async function remember(question: string, answer: string[]) {
        try {
            const { path } = await saveToDatabase(serverUrl, `## ${question}\n\n${answer.join(", ")}`, threadId);
            say(`Saved your answer to the database (${path}).`);
        } catch (error) {
            say(`Your answer was not saved to the database: ${reason(error)}`);
        }
    }

    // The server never sees these exchanges, so they are sent to its agent log.
    function record(userMessage: string, from: number) {
        const reply = messages.value
            .slice(from)
            .filter((message) => message.role === "agent")
            .map((message) => message.text)
            .join("\n\n");
        // A missing log entry must not get in the way of filling the form.
        fetch(`${serverUrl}/api/chat/log`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ threadId, userMessage, reply }),
        }).catch((error) => console.warn("[ai-extension] could not log the exchange:", reason(error)));
    }

    /** Shows what the user did, then records it with the agent's response to it. */
    async function exchange(userMessage: string, act: () => void | Promise<void>) {
        messages.value.push({ role: "user", text: userMessage });
        const from = messages.value.length;
        await act();
        record(userMessage, from);
    }

    async function confirm() {
        const question = current.value;
        if (!question?.answer || isBusy.value) return;
        const { answer } = question;
        await exchange("Fill in", async () => {
            await fill(question, answer);
            next();
        });
    }

    async function skip() {
        if (!current.value || isBusy.value) return;
        await exchange("Skip", next);
    }

    async function stop() {
        if (!current.value || isBusy.value) return;
        await exchange("Stop", () => {
            current.value = undefined;
            say(`Stopped: filled ${filled} of ${questions.length}.`);
        });
    }

    async function reply(text: string) {
        const question = current.value;
        if (!question || isBusy.value) return;
        const typed = text.trim();
        if (same(typed, "skip")) return skip();
        if (same(typed, "stop")) return stop();
        // "yes" may be one of the options, so options are checked first.
        const answer = parseReply(question, typed);
        if (question.answer && (!answer || !question.options.length) && /^(ok|okay|yes|confirm)$/i.test(typed)) {
            return confirm();
        }
        await exchange(typed, async () => {
            if (!answer) {
                say(`Please answer with one of: ${question.options.join(" | ")} (or skip).`);
                return;
            }
            await fill(question, answer);
            if (answer.join() !== question.answer?.join()) void remember(question.question, answer);
            next();
        });
    }

    return { current, isBusy, start, confirm, skip, stop, reply };
}
