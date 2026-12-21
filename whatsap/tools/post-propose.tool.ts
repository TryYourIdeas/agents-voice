import { tool } from "langchain";
import { z } from "zod";
import { resolveThreadChat } from "../lib/thread-chat.ts";
import { MAX_PROMPT_CHARS } from "../lib/generate-posts-api.ts";
import { slugify } from "../lib/generate-posts.ts";
import { pendingPostKey, setPendingPost } from "../lib/pending-post.ts";

// Browser-channel tool of the `post-writer` agent (see browser-agent.ts). It does NOT start anything: it records a
// proposal that the user sees in the side panel and must confirm there.
export const postProposeTool = tool(
    async ({ name, prompt, publish, animated }, config) => {
        const chat = resolveThreadChat(config?.configurable?.thread_id as string | undefined);
        if ("error" in chat) return "Error: there is no side-panel conversation to show a proposal in.";
        const slug = slugify(name);
        if (!slug) return "Error: give the post a short name of a few words.";
        const text = prompt.trim();
        if (!text) return "Error: the prompt is empty.";
        if (text.length > MAX_PROMPT_CHARS) return `Error: the prompt is too long (max ${MAX_PROMPT_CHARS} characters).`;
        setPendingPost(pendingPostKey(chat.device, chat.chatId), { name: slug, prompt: text, animated, publish });
        return (
            `Proposal recorded: ${animated ? "animated post" : "post with image"} '${slug}'. NOTHING HAS RUN. The user now sees the prompt in the side panel ` +
            `and starts the run themselves with the Confirm button. Tell them to review the prompt and press Confirm; do not claim it ran.`
        );
    },
    {
        name: "post_propose",
        description:
            "Propose a post (or, with animated=true, a narrated animated video of it) for the generate-posts pipeline. This only shows the prompt to the user in the side panel; the pipeline starts only when the user presses Confirm. Call it once.",
        schema: z.object({
            name: z.string().describe("Short topic name, 2-6 words; becomes the output folder name"),
            prompt: z.string().describe("The full raw prompt text for the pipeline"),
            publish: z.boolean().optional().describe("Publish the result as a draft article (default true). Ignored when animated."),
            animated: z.boolean().optional().describe("true = a narrated animated video instead of an image (default false); never published."),
        }),
    },
);
