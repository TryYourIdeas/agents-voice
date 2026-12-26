import { tool } from "langchain";
import { z } from "zod";
import { loadSource, originOf, outboxFromEnv } from "../lib/outbox-source.ts";
import { resolveThreadChat } from "../lib/thread-chat.ts";
import { parseDeviceThreadId } from "../lib/devices.ts";

export const QUEUED_REPLY =
    "The message is in the list of messages to send. It was NOT sent. Tell the user to open the web UI, " +
    "'Send message to multiple channels', to choose the recipients and send it.";

// Queues only: the user sends from the web UI (Outbound Sharing in docs/domain/).
export const queueMessageTool = tool(
    async ({ text, file }: { text?: string; file?: string }, config) => {
        const threadId = config?.configurable?.thread_id as string | undefined;
        const parsed = threadId ? parseDeviceThreadId(threadId) : undefined;
        if (!parsed) return "Could not queue the message: no device in this context.";
        try {
            await outboxFromEnv().queue({
                device: parsed.device,
                queuedFrom: await originOf(threadId!),
                text,
                file: file ? await loadSource(config, file) : undefined,
            });
            return QUEUED_REPLY;
        } catch (err) {
            console.error(`[outbox] queue failed:`, err);
            return `Could not queue the message: ${(err as Error).message}`;
        }
    },
    {
        name: "queue_message",
        description:
            "Put a message in the list of messages that the user sends to other chats from the web UI. It does not send. " +
            "Use it when the user asks to queue, share or forward a text or a file (image, video, animation, document) to channels, " +
            "groups or contacts.",
        schema: z.object({
            text: z.string().optional().describe("The text, or the caption of the file"),
            file: z
                .string()
                .optional()
                .describe("A file in your directory (relative or /s3/...), or a file link that get_job or post_generate returned (do not download it)"),
        }),
    }
);
