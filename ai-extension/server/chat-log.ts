// Records the side panel's exchanges in the agent log database that the /logs
// page shows. Model calls and tool calls made during `run` are attached to the turn.
import { loggedTurn, reasoningModelName } from "langchain-agent-kit";

export const AGENT_NAME = "ai-extension";

export function logExchange(threadId: string | undefined, userMessage: string, run: () => Promise<string>): Promise<string> {
    return loggedTurn(
        {
            // No device: replay needs one, and cannot run this agent.
            chatId: "side-panel",
            threadId,
            agent: AGENT_NAME,
            model: process.env.ANTHROPIC_MODEL,
            reasoningModel: reasoningModelName(),
            userMessage,
        },
        run
    );
}
