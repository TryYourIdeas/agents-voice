import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/vue";
import ChatView from "./ChatView.vue";

vi.mock("../composables/usePageContext.ts", () => ({
    grabSelection: vi.fn(async () => ({ type: "selection", text: "sel text", url: "https://example.com" })),
    grabPageText: vi.fn(async () => ({ type: "page", text: "page text", url: "https://example.com" })),
    grabJobPage: vi.fn(() => new Promise(() => {})),
    grabPageHtml: vi.fn(async () => ({ html: "<p>x</p>", url: "https://example.com", title: "T" })),
}));
vi.mock("../utils/pageArchive.ts", () => ({
    buildPageArchive: vi.fn(async () => ({ filename: "t.zip", data: new Uint8Array([1]), failedImages: 0 })),
}));
vi.mock("../utils/saveFolder.ts", () => ({
    getSaveFolder: vi.fn(async () => ({ name: "pending-organize" })),
    chooseSaveFolder: vi.fn(async () => ({ name: "other" })),
    writeNewFile: vi.fn(async () => "t.zip"),
}));

beforeEach(() => {
    vi.stubGlobal(
        "fetch",
        vi.fn(async () => ({ ok: true, json: async () => ({ reply: "agent reply" }) }))
    );
});

describe("ChatView", () => {
    const saveButton = () => screen.getByRole("button", { name: /save as markdown/i });

    it("saves the page as a zip in the chosen folder", async () => {
        const { writeNewFile } = await import("../utils/saveFolder.ts");
        render(ChatView);
        await fireEvent.click(saveButton());

        expect(await screen.findByRole("status")).toHaveTextContent("Saved t.zip to pending-organize.");
        expect(writeNewFile).toHaveBeenCalledWith({ name: "pending-organize" }, "t.zip", new Uint8Array([1]));
    });

    it("saves nothing when the user closes the folder picker", async () => {
        const { getSaveFolder, writeNewFile } = await import("../utils/saveFolder.ts");
        vi.mocked(getSaveFolder).mockResolvedValueOnce(undefined);
        vi.mocked(writeNewFile).mockClear();
        render(ChatView);
        await fireEvent.click(saveButton());

        await vi.waitFor(() => expect(saveButton()).toBeEnabled());
        expect(writeNewFile).not.toHaveBeenCalled();
        expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("lets the user change the save folder", async () => {
        const { chooseSaveFolder } = await import("../utils/saveFolder.ts");
        render(ChatView);
        await fireEvent.click(screen.getByRole("button", { name: /change folder/i }));

        expect(await screen.findByRole("status")).toHaveTextContent("Pages are now saved to other.");
        expect(chooseSaveFolder).toHaveBeenCalled();
    });

    it("disables the button while saving and reports images that failed", async () => {
        const { buildPageArchive } = await import("../utils/pageArchive.ts");
        let finish!: () => void;
        vi.mocked(buildPageArchive).mockReturnValueOnce(
            new Promise((done) => {
                finish = () => done({ filename: "t.zip", data: new Uint8Array(), failedImages: 2 });
            })
        );
        render(ChatView);
        await fireEvent.click(saveButton());
        expect(saveButton()).toBeDisabled();

        await vi.waitFor(() => expect(buildPageArchive).toHaveBeenCalled());
        finish();
        expect(await screen.findByRole("status")).toHaveTextContent("2 image(s) could not be downloaded");
        expect(saveButton()).toBeEnabled();
    });

    it("shows a visible error when saving fails", async () => {
        const { grabPageHtml } = await import("../composables/usePageContext.ts");
        vi.mocked(grabPageHtml).mockRejectedValueOnce(new Error("Cannot access a chrome:// URL"));
        render(ChatView);
        await fireEvent.click(saveButton());

        expect(await screen.findByRole("alert")).toHaveTextContent("Cannot access a chrome:// URL");
        expect(saveButton()).toBeEnabled();
    });

    it("has an accessible message input and send button", () => {
        render(ChatView);
        expect(screen.getByRole("textbox", { name: /message/i })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /send/i })).toBeInTheDocument();
    });

    it("sends a message on submit and renders the reply", async () => {
        render(ChatView);
        const input = screen.getByRole("textbox", { name: /message/i });
        await fireEvent.update(input, "hello");
        await fireEvent.click(screen.getByRole("button", { name: /send/i }));

        expect(await screen.findByText("agent reply")).toBeInTheDocument();
        expect(screen.getByText("hello")).toBeInTheDocument();
    });

    it("renders markdown in the agent's reply", async () => {
        vi.stubGlobal(
            "fetch",
            vi.fn(async () => ({ ok: true, json: async () => ({ reply: "**bold** and a [link](https://example.com)" }) }))
        );

        render(ChatView);
        const input = screen.getByRole("textbox", { name: /message/i });
        await fireEvent.update(input, "hi");
        await fireEvent.click(screen.getByRole("button", { name: /send/i }));

        const bold = await screen.findByText("bold");
        expect(bold.tagName).toBe("STRONG");

        const link = screen.getByRole("link", { name: "link" });
        expect(link).toHaveAttribute("href", "https://example.com");
        expect(link).toHaveAttribute("target", "_blank");
    });

    it("attaches selection context as a dismissible chip", async () => {
        render(ChatView);
        await fireEvent.click(screen.getByRole("button", { name: /use selection/i }));

        const chip = await screen.findByText(/sel text/i);
        expect(chip).toBeInTheDocument();

        await fireEvent.click(screen.getByRole("button", { name: /remove attached context/i }));
        expect(screen.queryByText(/sel text/i)).not.toBeInTheDocument();
    });

    it("shows a visible error when grabbing page context fails", async () => {
        const { grabPageText } = await import("../composables/usePageContext.ts");
        vi.mocked(grabPageText).mockRejectedValueOnce(new Error("Cannot access contents of the page"));

        render(ChatView);
        await fireEvent.click(screen.getByRole("button", { name: /use page/i }));

        expect(await screen.findByText(/cannot access contents of the page/i)).toBeInTheDocument();
    });

    it("shows a visible error when grabbing selection context fails", async () => {
        const { grabSelection } = await import("../composables/usePageContext.ts");
        vi.mocked(grabSelection).mockRejectedValueOnce(new Error("No active tab found"));

        render(ChatView);
        await fireEvent.click(screen.getByRole("button", { name: /use selection/i }));

        expect(await screen.findByText(/no active tab found/i)).toBeInTheDocument();
    });

    it("starts a job watch from the button and waits", async () => {
        const { grabJobPage } = await import("../composables/usePageContext.ts");
        render(ChatView);
        await fireEvent.click(screen.getByRole("button", { name: "Get Recent Jobs" }));

        expect(grabJobPage).toHaveBeenCalled();
        expect(screen.getByRole("button", { name: /reading jobs/i })).toBeDisabled();
    });
});
