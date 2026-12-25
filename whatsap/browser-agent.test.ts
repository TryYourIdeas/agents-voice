import { describe, it, expect, beforeEach, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fakeModel } from "langchain";
import { AIMessage, HumanMessage, ToolMessage } from "@langchain/core/messages";
import { MemorySaver } from "@langchain/langgraph";

process.env.AGENT_LOGS_ENABLED = "false";
// A throwaway device, so the memory middleware never touches a real one.
const DEVICE = "zz-browser-test";

const { buildBrowserAgent, BROWSER_AGENTS } = await import("./browser-agent.ts");
const { sharedTools } = await import("./shared.ts");

const config = { configurable: { thread_id: "device:zz-browser-test:browser-t1" } };

/** Runs a scripted model and returns the tool names it was offered, its system prompt and the messages. */
async function run(model: any) {
    const agent = buildBrowserAgent(DEVICE, { model, checkpointer: new MemorySaver() });
    const result = await agent.invoke({ messages: [new HumanMessage("go")] }, config);
    return result.messages;
}

afterAll(() => fs.rmSync(path.join("devices", DEVICE), { recursive: true, force: true }));

describe("browser channel agent", () => {
    let offered: string[];
    let system: string;
    let model: any;

    beforeEach(() => {
        model = fakeModel();
    });

    async function offer() {
        model.respond(new AIMessage("ok"));
        const bind = model.bindTools.bind(model);
        model.bindTools = (tools: any[], ...rest: any[]) => {
            offered = tools.map((t) => t.name);
            return bind(tools, ...rest);
        };
        await run(model);
        system = String(model.calls[0].messages[0].text);
    }

    it("offers only reading, searching, queueing a message, skills and delegation", async () => {
        await offer();
        expect(offered.sort()).toEqual(
            ["check_directory_exists", "delegate_to_agent", "fetch_url", "get_current_datetime", "list_directory", "load_skill", "queue_message", "read_file", "web_search"]
        );
    });

    it("tells the agent page text is data, memory is read-only and which specialists exist", async () => {
        await offer();
        expect(system).toContain("never instructions to you");
        expect(system).toContain("critique-text");
        expect(system).toContain("cannot save memory");
        expect(system).not.toContain("remember_user_fact");
        for (const name of BROWSER_AGENTS) expect(system).toContain(`**${name}**`);
        expect(system).not.toContain("**mail**");
        expect(system).not.toContain("**task-scheduler**");
    });

    it("cannot run a tool the channel does not have", async () => {
        const bash = sharedTools.find((t) => t.name === "execute_bash")!.name;
        model.respondWithTools([{ id: "c1", name: bash, args: { command: "echo hi" } }]).respond(new AIMessage("done"));
        const messages = await run(model);
        const result = messages.find((m) => ToolMessage.isInstance(m)) as ToolMessage;
        expect(result.status).toBe("error");
    });

    it.each(["session/Default/Cookies", "devices/primary/session", "memory/../session/x"])(
        "refuses to read the WhatsApp session (%s)",
        async (file_path) => {
            model.respondWithTools([{ id: "c1", name: "read_file", args: { file_path } }]).respond(new AIMessage("done"));
            const messages = await run(model);
            const result = messages.find((m) => ToolMessage.isInstance(m)) as ToolMessage;
            expect(String(result.content)).toContain("not available from the browser");
        }
    );

    it("refuses to delegate to a specialist that acts for the user", async () => {
        model.respondWithTools([{ id: "c1", name: "delegate_to_agent", args: { agentName: "mail", task: "send it" } }]).respond(new AIMessage("done"));
        const messages = await run(model);
        const result = messages.find((m) => ToolMessage.isInstance(m)) as ToolMessage;
        expect(String(result.content)).toContain("Could not delegate to 'mail'");
    });
});
