import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/vue";
import ChatView from "./ChatView.vue";
import { fillTabFields, scanActiveForm } from "../composables/usePageContext.ts";

vi.mock("../composables/usePageContext.ts", () => ({
    scanActiveForm: vi.fn(),
    fillTabFields: vi.fn(),
}));

const question = (over: object) => ({
    question: "Email?", kind: "text", fieldIds: ["f1"], options: [], answer: null, source: null, ...over,
});
let questions: object[];
let saved: string[];
let logged: { userMessage: string; reply: string }[];

beforeEach(() => {
    saved = [];
    logged = [];
    vi.mocked(scanActiveForm).mockReset().mockResolvedValue({
        tabId: 7, url: "u", title: "t", html: "<input>", truncated: false,
        fields: [{ id: "f1", kind: "text", label: "Email" }],
    });
    vi.mocked(fillTabFields).mockReset().mockResolvedValue([]);
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: { body: string }) => {
        if (url.endsWith("/api/chat/log")) {
            logged.push(JSON.parse(init.body));
            return { ok: true, json: async () => ({}) };
        }
        if (url.endsWith("/api/knowledge")) {
            saved.push(JSON.parse(init.body).text);
            return { ok: true, json: async () => ({ path: "note.md", description: "d" }) };
        }
        return { ok: true, json: async () => ({ questions, truncated: false }) };
    }));
});

const click = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
async function type(text: string) {
    await fireEvent.update(screen.getByRole("textbox", { name: /^message$/i }), text);
    await click(/^send$/i);
}
async function start() {
    render(ChatView);
    await click(/^fill form$/i);
}

describe("Fill form", () => {
    it("fills a found answer only after the user confirms it, without saving it again", async () => {
        questions = [question({ answer: ["a@b.c"], source: "contact.md" })];
        await start();

        expect(await screen.findByText(/Proposed answer: a@b.c \(from contact.md\)/)).toBeInTheDocument();
        expect(fillTabFields).not.toHaveBeenCalled();
        await click(/^fill in$/i);

        expect(await screen.findByText(/Done: filled 1 of 1/)).toBeInTheDocument();
        expect(fillTabFields).toHaveBeenCalledWith(7, [{ fieldId: "f1", value: "a@b.c" }]);
        expect(saved).toEqual([]);
        expect(logged).toMatchObject([{ userMessage: "Fill in", reply: expect.stringContaining("Done: filled 1 of 1") }]);
        expect(screen.queryByRole("group", { name: /form answer/i })).not.toBeInTheDocument();
    });

    it("asks for a missing answer, fills it and saves it to the database", async () => {
        questions = [question({})];
        await start();
        await screen.findByText(/couldn't find an answer/);
        expect(screen.queryByRole("button", { name: /^fill in$/i })).not.toBeInTheDocument();
        await type("ana@example.com");

        expect(await screen.findByText(/Saved your answer to the database \(note.md\)/)).toBeInTheDocument();
        expect(fillTabFields).toHaveBeenCalledWith(7, [{ fieldId: "f1", value: "ana@example.com" }]);
        expect(saved).toEqual(["## Email?\n\nana@example.com"]);
    });

    it("accepts only listed options and clicks the matching radio", async () => {
        questions = [question({ kind: "radio", fieldIds: ["f2", "f3"], options: ["Yes", "No"], answer: ["No"] })];
        await start();
        await screen.findByText(/Options: Yes \| No/);
        await type("maybe");
        expect(await screen.findByText(/Please answer with one of/)).toBeInTheDocument();
        await type("yes");

        await vi.waitFor(() => expect(saved).toEqual(["## Email?\n\nYes"]));
        expect(fillTabFields).toHaveBeenCalledWith(7, [{ fieldId: "f2", value: "Yes" }]);
    });

    it("skips and stops without filling", async () => {
        questions = [question({ answer: ["x"] }), question({ question: "Phone?" })];
        await start();
        await screen.findByText(/Question 1 of 2/);
        await click(/^skip$/i);
        await screen.findByText(/Question 2 of 2: Phone\?/);
        await click(/^stop$/i);

        expect(await screen.findByText(/Stopped: filled 0 of 2/)).toBeInTheDocument();
        expect(fillTabFields).not.toHaveBeenCalled();
    });

    it("says when a field could not be filled", async () => {
        vi.mocked(fillTabFields).mockResolvedValueOnce(["f1"]);
        questions = [question({ answer: ["x"] })];
        await start();
        await screen.findByText(/Proposed answer/);
        await type("ok");

        expect(await screen.findByText(/couldn't fill that field/)).toBeInTheDocument();
        expect(screen.getByText(/Done: filled 0 of 1/)).toBeInTheDocument();
    });

    it("reports a page without fields or that cannot be read", async () => {
        vi.mocked(scanActiveForm).mockRejectedValueOnce(new Error("Cannot access a chrome:// URL"));
        await start();
        expect(await screen.findByText(/Could not read the form: Cannot access/)).toBeInTheDocument();
    });
});

describe("Add to database", () => {
    it("saves the typed Markdown and shows the file name", async () => {
        render(ChatView);
        await click(/add to database/i);
        const save = screen.getByRole("button", { name: /^save$/i });
        expect(save).toBeDisabled();
        await fireEvent.update(screen.getByRole("textbox", { name: /markdown text/i }), "# Jobs");
        await fireEvent.click(save);

        expect(await screen.findByRole("status")).toHaveTextContent("Saved as note.md");
        expect(saved).toEqual(["# Jobs"]);
        await click(/cancel/i);
        expect(screen.queryByRole("textbox", { name: /markdown text/i })).not.toBeInTheDocument();
    });
});
