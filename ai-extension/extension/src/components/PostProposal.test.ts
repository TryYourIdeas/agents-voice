import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/vue";
import PostProposal from "./PostProposal.vue";

const proposal = { id: "p1", name: "topic", prompt: "Write about <b>X</b>", animated: false, publish: true };

describe("PostProposal", () => {
    it("shows the prompt as plain text and says nothing has run", () => {
        render(PostProposal, { props: { proposal, busy: false } });
        expect(screen.getByRole("region", { name: /post with image: topic/i })).toBeInTheDocument();
        expect(screen.getByLabelText("Prompt")).toHaveTextContent("Write about <b>X</b>");
        expect(screen.getByText(/nothing has run/i)).toBeInTheDocument();
    });

    it("confirms with the publish choice and can be cancelled", async () => {
        const { emitted } = render(PostProposal, { props: { proposal, busy: false } });
        await fireEvent.click(screen.getByLabelText(/publish as a draft/i));
        await fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
        await fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
        expect(emitted().confirm).toEqual([[false]]);
        expect(emitted().discard).toHaveLength(1);
    });

    it("offers no publishing for an animation and locks the buttons while busy", () => {
        render(PostProposal, { props: { proposal: { ...proposal, animated: true, publish: false }, busy: true } });
        expect(screen.queryByLabelText(/publish as a draft/i)).not.toBeInTheDocument();
        expect(screen.getByText(/never published/i)).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Confirm" })).toBeDisabled();
    });

    it("shows the step while a run goes", () => {
        render(PostProposal, { props: { run: { name: "topic", animated: false, status: "running", progress: { index: 3, total: 9, label: "Humanize post" } }, busy: false } });
        expect(screen.getByRole("status")).toHaveTextContent('Generating "topic": step 3/9, Humanize post');
    });
});
