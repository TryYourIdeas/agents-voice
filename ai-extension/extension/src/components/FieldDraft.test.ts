import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/vue";
import ChatView from "./ChatView.vue";
import {
    activeTabId, cancelTabPick, fillTabFields, grabPageText, pickTabField, readFieldIdentity, scanPickedField,
} from "../composables/usePageContext.ts";

vi.mock("../composables/usePageContext.ts", () => ({
    activeTabId: vi.fn(),
    cancelTabPick: vi.fn(),
    fillTabFields: vi.fn(),
    grabPageText: vi.fn(),
    pickTabField: vi.fn(),
    readFieldIdentity: vi.fn(),
    scanActiveForm: vi.fn(),
    scanPickedField: vi.fn(),
}));

const draftReply = (over: object = {}) => ({
    question: "Why us?", kind: "text", fieldIds: ["f2"], options: [],
    draft: ["Draft one"], missing: [], sources: ["work.md"], tooLong: false, ...over,
});
let replies: ({ ok: boolean; body: object })[];
let asked: Record<string, unknown>[];
let logged: { userMessage: string }[];

beforeEach(() => {
    replies = [];
    asked = [];
    logged = [];
    vi.mocked(activeTabId).mockReset().mockResolvedValue(7);
    vi.mocked(readFieldIdentity).mockReset().mockResolvedValue("why");
    vi.mocked(pickTabField).mockReset().mockResolvedValue(true);
    vi.mocked(cancelTabPick).mockReset().mockResolvedValue(undefined);
    vi.mocked(fillTabFields).mockReset().mockResolvedValue([]);
    vi.mocked(grabPageText).mockReset().mockResolvedValue({ type: "page", text: "JOB AD", url: "https://job" });
    vi.mocked(scanPickedField).mockReset().mockResolvedValue({
        tabId: 7, url: "u", title: "t", html: "<textarea>", truncated: false,
        fields: [
            { id: "f1", kind: "text", label: "Name" },
            { id: "f2", kind: "text", label: "Why us?", value: "my start", maxLength: 100 },
        ],
        selected: { id: "f2", group: ["f2"] },
    });
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: { body: string }) => {
        if (url.endsWith("/api/chat/log")) {
            logged.push(JSON.parse(init.body));
            return { ok: true, json: async () => ({}) };
        }
        asked.push(JSON.parse(init.body));
        const next = replies.shift() ?? { ok: true, body: draftReply() };
        return { ok: next.ok, json: async () => next.body };
    }));
});

const button = (name: RegExp) => screen.getByRole("button", { name });
const click = (name: RegExp) => fireEvent.click(button(name));
async function type(text: string) {
    await fireEvent.update(screen.getByRole("textbox", { name: /^message$/i }), text);
    await click(/^send$/i);
}
async function start() {
    render(ChatView);
    await click(/^help with a field$/i);
}

describe("Help with a field", () => {
    it("shows a draft and changes the page only on Fill in", async () => {
        await start();

        expect(await screen.findByText(/Draft \(9 of 100 characters\):\s*Draft one/)).toHaveTextContent("Current text: my start");
        expect(asked[0]).toMatchObject({ selectedId: "f2", fields: [{ id: "f2" }] });
        expect(asked[0].fields).toHaveLength(1);
        expect(fillTabFields).not.toHaveBeenCalled();
        await click(/^fill in$/i);

        expect(await screen.findByText(/Filled\. Review the form/)).toBeInTheDocument();
        expect(fillTabFields).toHaveBeenCalledWith(7, [{ fieldId: "f2", value: "Draft one" }]);
        expect(logged.map((entry) => entry.userMessage)).toEqual(["Fill in"]);
    });

    it("sends typed text as an instruction with the previous draft, not as the answer", async () => {
        await start();
        await screen.findByText(/Draft one/);
        replies.push({ ok: true, body: draftReply({ draft: ["Draft two"] }) });
        await type("shorter");

        expect(await screen.findByText(/Draft two/)).toBeInTheDocument();
        expect(asked[1]).toMatchObject({ instructions: ["shorter"], previousDraft: "Draft one" });
        expect(fillTabFields).not.toHaveBeenCalled();
        await type("ok");
        expect(fillTabFields).toHaveBeenCalledWith(7, [{ fieldId: "f2", value: "Draft two" }]);
    });

    it("keeps the draft when the server fails", async () => {
        await start();
        await screen.findByText(/Draft one/);
        replies.push({ ok: false, body: { error: "model down" } });
        await type("shorter");

        expect(await screen.findByText(/Could not write a draft: model down/)).toBeInTheDocument();
        await click(/^fill in$/i);
        expect(fillTabFields).toHaveBeenCalledWith(7, [{ fieldId: "f2", value: "Draft one" }]);
    });

    it("keeps the attached context for the next field", async () => {
        render(ChatView);
        await click(/^use page$/i);
        await screen.findByText(/page: JOB AD/);
        await click(/^help with a field$/i);
        await screen.findByText(/Draft one/);

        expect(asked[0].context).toMatchObject({ text: "JOB AD" });
        expect(screen.getByText(/page: JOB AD/)).toBeInTheDocument();
    });

    it.each([
        [{ tooLong: true }, /longer than the field allows/],
        [{ draft: null, missing: ["notice period"] }, /I can't write this yet\.\s*Missing: notice period/],
    ])("offers no Fill in for %o", async (over, message) => {
        replies.push({ ok: true, body: draftReply(over) });
        await start();

        expect(await screen.findByText(message)).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /^fill in$/i })).not.toBeInTheDocument();
    });

    it("keeps the draft when the field cannot be filled", async () => {
        vi.mocked(fillTabFields).mockResolvedValue(["f2"]);
        await start();
        await screen.findByText(/Draft one/);
        await click(/^fill in$/i);

        expect(await screen.findByText(/I couldn't fill that field/)).toBeInTheDocument();
        expect(button(/^fill in$/i)).toBeEnabled();
    });

    it("returns to idle when no field is picked or the page goes away", async () => {
        vi.mocked(pickTabField).mockResolvedValueOnce(false).mockRejectedValueOnce(new Error("tab closed"));
        await start();
        expect(await screen.findByText(/No field was picked/)).toBeInTheDocument();

        await click(/^help with a field$/i);
        expect(await screen.findByText(/Could not pick a field: tab closed/)).toBeInTheDocument();
        expect(button(/^help with a field$/i)).toBeEnabled();
    });

    it("cancels the pick with Escape in the panel", async () => {
        vi.mocked(pickTabField).mockReturnValue(new Promise(() => {}));
        await start();
        await screen.findByText(/Click a field on the page/);
        expect(button(/^send$/i)).toBeDisabled();
        await fireEvent.keyDown(window, { key: "Escape" });

        expect(cancelTabPick).toHaveBeenCalledWith(7);
        expect(screen.queryByText(/Click a field on the page/)).not.toBeInTheDocument();
        expect(button(/^help with a field$/i)).toBeEnabled();
    });

    it("has named controls and blocks Fill form while a draft is open", async () => {
        await start();
        await screen.findByText(/Draft one/);

        const group = screen.getByRole("group", { name: "Field draft" });
        expect(within(group).getByRole("button", { name: "Fill in" })).toBeEnabled();
        expect(button(/^fill form$/i)).toBeDisabled();
        expect(button(/^help with a field$/i)).toBeDisabled();
        await fireEvent.click(within(group).getByRole("button", { name: "Cancel" }));
        expect(button(/^fill form$/i)).toBeEnabled();
    });
});

describe("Help with a field after review", () => {
    it("does not write into a field that now asks another question", async () => {
        await start();
        await screen.findByText(/Draft one/);
        vi.mocked(readFieldIdentity).mockResolvedValue("salary");
        await click(/^fill in$/i);

        expect(await screen.findByText(/I couldn't fill that field/)).toBeInTheDocument();
        expect(fillTabFields).not.toHaveBeenCalled();
    });

    it("says it is writing and lets the user cancel", async () => {
        let answer!: (value: unknown) => void;
        vi.stubGlobal("fetch", vi.fn(() => new Promise((resolve) => (answer = resolve))));
        await start();
        await screen.findByText(/Writing a draft/);
        await click(/^cancel$/i);
        answer({ ok: true, json: async () => draftReply() });
        await new Promise((done) => setTimeout(done));

        expect(screen.queryByText(/Draft one/)).not.toBeInTheDocument();
        expect(screen.queryByText(/Writing a draft/)).not.toBeInTheDocument();
        expect(button(/^help with a field$/i)).toBeEnabled();
    });

    it("keeps the earlier draft when a change cannot be written", async () => {
        await start();
        await screen.findByText(/Draft one/);
        replies.push({ ok: true, body: draftReply({ draft: null, missing: ["Kubernetes experience"] }) });
        await type("mention Kubernetes");

        expect(await screen.findByText(/The earlier draft is still here/)).toBeInTheDocument();
        await click(/^fill in$/i);
        expect(fillTabFields).toHaveBeenCalledWith(7, [{ fieldId: "f2", value: "Draft one" }]);
    });
});
