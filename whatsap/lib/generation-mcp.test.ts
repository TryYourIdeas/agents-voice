import { describe, expect, it, vi } from "vitest";
import { GENERATION_TOOL_NAMES, loadGenerationTools } from "./generation-mcp.ts";
import { listAvailableAgents, readAgentHeader } from "../named-agents.ts";
import { browserToolsOf } from "../browser-agent.ts";

const env = { GENERATION_MCP_URL: "http://generation-mcp:3120/mcp", GENERATION_MCP_TOKEN: "t" };

describe("loadGenerationTools", () => {
    it("returns no tools when the URL is empty, without a connection", async () => {
        const connect = vi.fn();
        await expect(loadGenerationTools({}, connect)).resolves.toEqual([]);
        expect(connect).not.toHaveBeenCalled();
    });

    it("returns no tools when the server is down", async () => {
        const connect = vi.fn(async () => { throw new Error("ECONNREFUSED"); });
        await expect(loadGenerationTools(env, connect)).resolves.toEqual([]);
    });

    it("returns no tools when nothing listens at the URL (real client)", async () => {
        await expect(loadGenerationTools({ ...env, GENERATION_MCP_URL: "http://127.0.0.1:1/mcp" })).resolves.toEqual([]);
    });

    it("sends the bearer token", async () => {
        const connect = vi.fn(async () => [{ name: "get_job" }] as any);
        await expect(loadGenerationTools(env, connect)).resolves.toEqual([{ name: "get_job" }]);
        expect(connect).toHaveBeenCalledWith(env.GENERATION_MCP_URL, { Authorization: "Bearer t" });
    });
});

describe("who gets the generation tools", () => {
    it("only post-writer", () => {
        const allowed = listAvailableAgents().filter((a) => readAgentHeader(a)?.allowedTools?.some((t) => GENERATION_TOOL_NAMES.includes(t)));
        expect(allowed).toEqual(["post-writer"]);
        expect(readAgentHeader("post-writer")!.allowedTools).toEqual(expect.arrayContaining(GENERATION_TOOL_NAMES));
    });

    it("not the browser profile", () => {
        const names = browserToolsOf("post-writer").map((t) => t.name);
        expect(names.filter((n) => GENERATION_TOOL_NAMES.includes(n))).toEqual([]);
    });
});
