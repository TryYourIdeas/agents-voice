import { describe, expect, it, vi } from "vitest";
import { learnRecipe, RecipeRefused } from "./job-learn.ts";

const page = { url: "https://a.example/list", title: "A jobs", html: `<ul><li><h3>Dev</h3><a href="/j/1">see</a></li></ul>` };
const good = JSON.stringify({ item: "li", title: "h3", link: "a", idParams: [] });
const bad = JSON.stringify({ item: ".none", title: "h3", link: "a", idParams: [] });

describe("learnRecipe", () => {
    it("gives the recipe and the jobs it finds", async () => {
        const learned = await learnRecipe(async () => good, page, 60000);
        expect(learned.recipe.item).toBe("li");
        expect(learned.postings.map((p) => p.title)).toEqual(["Dev"]);
    });

    it("tells the model what was wrong on the second try", async () => {
        const ask = vi.fn<(system: string, user: string) => Promise<string>>().mockResolvedValueOnce(bad).mockResolvedValueOnce(good);
        expect((await learnRecipe(ask, page, 60000)).recipe.item).toBe("li");
        expect(ask.mock.calls[1][1]).toMatch(/found no job/);
    });

    it("refuses after two recipes that find nothing", async () => {
        const ask = vi.fn(async () => bad);
        await expect(learnRecipe(ask, page, 60000)).rejects.toThrow(RecipeRefused);
        expect(ask).toHaveBeenCalledTimes(2);
    });
});
