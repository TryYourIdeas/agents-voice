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
