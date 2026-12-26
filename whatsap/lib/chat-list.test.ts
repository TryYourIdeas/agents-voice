import { afterEach, describe, expect, it, vi } from "vitest";
import { listRecipients } from "./chat-list.ts";

afterEach(() => vi.unstubAllGlobals());

describe("listRecipients", () => {
    it("lists groups and users by name, without newsletters, broadcasts or status", async () => {
        const chats = [
            { id: { _serialized: "2@g.us" }, formattedTitle: "Team" },
            { id: { _serialized: "1@c.us", user: "1" } },
            { id: { _serialized: "3@lid" }, name: "Ana" },
            { id: { _serialized: "4@newsletter" }, name: "News" },
            { id: { _serialized: "status@broadcast" }, name: "Status" },
        ];
        vi.stubGlobal("window", { require: () => ({ Chat: { getModelsArray: () => chats } }) });
        const client = { pupPage: { evaluate: async (fn: () => unknown) => fn() } };

        expect(await listRecipients(client)).toEqual([
            { id: "1@c.us", name: "1", isGroup: false },
            { id: "3@lid", name: "Ana", isGroup: false },
            { id: "2@g.us", name: "Team", isGroup: true },
        ]);
    });
});
