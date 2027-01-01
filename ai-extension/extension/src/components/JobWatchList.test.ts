import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/vue";
import JobWatchList from "./JobWatchList.vue";

const watch = (id: number, failures = 0) => ({ id, url: `https://a.example/${id}`, title: `Page ${id}`, failures });

describe("JobWatchList", () => {
    it("lists the watched pages and stops one", async () => {
        const { emitted } = render(JobWatchList, { props: { watches: [watch(1), watch(2, 3)], busy: false } });
        expect(screen.getByRole("link", { name: "Page 1" })).toHaveAttribute("href", "https://a.example/1");
        expect(screen.getAllByText("Not working")).toHaveLength(1);
        await fireEvent.click(screen.getByRole("button", { name: "Stop watching Page 1" }));
        expect(emitted().stop).toEqual([[1]]);
    });

    it("shows nothing when no page is watched", () => {
        render(JobWatchList, { props: { watches: [], busy: false } });
        expect(screen.queryByRole("list")).not.toBeInTheDocument();
    });
});
