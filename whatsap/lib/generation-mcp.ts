// The generation MCP server of generate-posts: one tool for each single item (refer to
// generate-posts/docs/user-guides/mcp.md). Full posts still use post_generate.
import { MultiServerMCPClient } from "@langchain/mcp-adapters";
import type { StructuredToolInterface } from "@langchain/core/tools";

export const GENERATION_TOOL_NAMES = [
    "write_article", "write_social_post", "write_tip", "generate_image", "generate_video",
    "generate_animation", "publish_draft", "get_job",
];

export type Connect = (url: string, headers: Record<string, string>) => Promise<StructuredToolInterface[]>;

const connectOverHttp: Connect = (url, headers) =>
    new MultiServerMCPClient({
        prefixToolNameWithServerName: false,
        additionalToolNamePrefix: "",
        mcpServers: { generation: { transport: "http", url, headers, automaticSSEFallback: false } },
    }).getTools();

const ATTEMPTS = 5;

/** The tools, or none: the bot must start without the server. It tries again, because both can start together. */
export async function loadGenerationTools(
    env: Record<string, string | undefined> = process.env,
    connect: Connect = connectOverHttp,
    retryDelayMs = 2000,
): Promise<StructuredToolInterface[]> {
    const url = env.GENERATION_MCP_URL;
    if (!url) return [];
    for (let attempt = 1; ; attempt++) {
        try {
            const tools = await connect(url, { Authorization: `Bearer ${env.GENERATION_MCP_TOKEN ?? ""}` });
            console.log(`[generation-mcp] loaded ${tools.length} tools from ${url}`);
            return tools;
        } catch (err) {
            if (attempt >= ATTEMPTS) {
                console.warn(`[generation-mcp] no tools: ${(err as Error).message}`);
                return [];
            }
            await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
        }
    }
}
