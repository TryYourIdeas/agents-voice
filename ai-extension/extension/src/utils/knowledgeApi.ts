import { threadId } from "../composables/useChat.ts";

/** POSTs JSON to the ai-extension server and returns its reply, or throws its error. */
export async function postJson<T>(url: string, body: unknown): Promise<T> {
    const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    return data as T;
}

export function saveToDatabase(
    serverUrl: string,
    text: string,
    threadId: string
): Promise<{ path: string; description: string }> {
    return postJson(`${serverUrl}/api/knowledge`, { text, threadId });
}

/** The server does not see what the panel handles itself, so it is sent to the agent log. */
export function logPanelExchange(serverUrl: string, userMessage: string, reply: string): void {
    // A missing log entry must not get in the way of filling a form.
    fetch(`${serverUrl}/api/chat/log`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ threadId, userMessage, reply }),
    }).catch((error) => console.warn("[ai-extension] could not log the exchange:", String(error)));
}
