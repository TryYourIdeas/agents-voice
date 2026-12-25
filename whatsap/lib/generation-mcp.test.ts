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
        await expect(loadGenerationTools(env, connect, 0)).resolves.toEqual([]);
        expect(connect).toHaveBeenCalledTimes(5);
    });

    it("tries again when the server is not ready yet", async () => {
        const connect = vi.fn().mockRejectedValueOnce(new Error("ECONNREFUSED")).mockResolvedValue([{ name: "get_job" }]);
        await expect(loadGenerationTools(env, connect, 0)).resolves.toEqual([{ name: "get_job" }]);
    });

    it("returns no tools when nothing listens at the URL (real client)", async () => {
        await expect(loadGenerationTools({ ...env, GENERATION_MCP_URL: "http://127.0.0.1:1/mcp" }, undefined, 0)).resolves.toEqual([]);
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

describe("post-writer and the generation tools", () => {
    const agent = readAgentHeader("post-writer")!;

    it("is offered single items, so the default agent delegates them", () => {
        for (const item of ["tip", "social", "image", "video"]) expect(agent.description).toContain(item);
    });

    it("stops waiting before the recursion limit, and gives the folder instead of an unusable link", () => {
        expect(agent.content).toContain("at most 5 times");
        expect(agent.content).toContain("generate-posts/jobs/<job id>/");
    });
});
