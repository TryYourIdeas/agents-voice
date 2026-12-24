import { createMiddleware } from "langchain";
import { extractText, leakedToolCallName } from "../util.ts";

// A turn that ends on a tool call written as text did not do its work. Failing it keeps the XML out of the chat
// and leaves a scheduled task due, so it is retried. Listed before the logger, so the reply is still logged.
export const leakedToolCallMiddleware = createMiddleware({
    name: "leakedToolCallMiddleware",
    wrapModelCall: async (request, handler) => {
        const response: any = await handler(request);
        const name = response?.tool_calls?.length ? undefined : leakedToolCallName(extractText(response?.content ?? ""));
        if (name) throw new Error(`the model wrote a tool call as text instead of making it: ${name}`);
        return response;
    },
});
