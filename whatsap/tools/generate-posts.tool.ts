import { tool } from "langchain";
import { z } from "zod";
import { queuePrompt, runPipeline } from "../lib/generate-posts.ts";
import { generatePost } from "../lib/generate-posts-api.ts";

// Named-agent-only tools (registered in named-agents.ts, used by the `post-writer` agent).

export const postQueuePromptTool = tool(
  async ({ name, prompt }) => {
    try {
      const { name: n, file } = queuePrompt(name, prompt);
      return `Queued prompt '${n}' (${file}). Call post_run_pipeline to generate it.`;
    } catch (e: any) {
      return `Error: ${e.message}`;
    }
  },
  {
    name: "post_queue_prompt",
    description:
      "Save the raw prompt for a post-with-image in the generate-posts queue (prompts-post/pending/<name>.md). Fails if other prompts are already queued.",
    schema: z.object({
      name: z.string().describe("Short topic name, 2-6 words; becomes the file name and output folder"),
      prompt: z.string().describe("The full raw prompt text for the pipeline"),
    }),
  },
);

export const postRunPipelineTool = tool(
  async ({ publish }) => {
    try {
      const r = await runPipeline({ publish: publish !== false });
      const lines = [
        r.ok ? "Pipeline finished." : "Pipeline FAILED.",
        r.title ? `Title: ${r.title}` : "",
        r.slug ? `Slug: ${r.slug}` : "",
        `Published as draft: ${r.published ? "yes" : "no"}`,
        r.outputDir ? `Output: ${r.outputDir} (${r.files.join(", ")})` : "",
        `--- log tail ---\n${r.logTail}`,
      ];
      return lines.filter(Boolean).join("\n");
    } catch (e: any) {
      return `Error: ${e.message}`;
    }
  },
  {
    name: "post_run_pipeline",
    description:
      "Run the generate-posts pipeline on the queued prompt: writes the post, humanizes it, builds metadata, generates the image and (by default) publishes it as a DRAFT article on tryyourideas.com. Takes several minutes.",
    schema: z.object({
      publish: z.boolean().optional().describe("Publish the draft article (default true). false = generate files only."),
    }),
  },
);

// API-backed variant: one call queues the prompt on the generate-posts server and waits for the run.
export const postGenerateTool = tool(
  async ({ name, prompt, publish, animated }) => {
    try {
      const r = await generatePost({ name, prompt, publish: publish !== false, animated: animated === true });
      const lines = [
        r.ok ? "Pipeline finished." : "Pipeline FAILED.",
        r.title ? `Title: ${r.title}` : "",
        r.slug ? `Slug: ${r.slug}` : "",
        `Published as draft: ${r.published ? "yes" : "no"}${animated ? " (animations are never published)" : ""}`,
        r.files.length ? `Files:\n${r.files.map((f) => `- ${f.name}: ${f.url}`).join("\n")}` : "",
        `--- log tail ---\n${r.logTail}`,
      ];
      return lines.filter(Boolean).join("\n");
    } catch (e: any) {
      return `Error: ${e.message}`;
    }
  },
  {
    name: "post_generate",
    description:
      "Generate a post with an image through the generate-posts server: queues the raw prompt, writes and humanizes the post, builds metadata, generates the image and (by default) publishes it as a DRAFT article on tryyourideas.com. Takes several minutes; call it once. With animated=true it instead produces a narrated animated video of the post (mp4 with captions, music and voice; slower, often 10+ minutes) and is NOT published.",
    schema: z.object({
      name: z.string().describe("Short topic name, 2-6 words; becomes the output folder name"),
      prompt: z.string().describe("The full raw prompt text for the pipeline"),
      publish: z.boolean().optional().describe("Publish the draft article (default true). false = generate files only. Ignored when animated."),
      animated: z.boolean().optional().describe("true = produce an animated, narrated video of the post instead of an image (default false)."),
    }),
  },
);
