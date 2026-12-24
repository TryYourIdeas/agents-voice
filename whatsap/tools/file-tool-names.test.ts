import { describe, it, expect } from "vitest";
import { sharedTools } from "../shared.ts";

// The model server only reads a call as a call when its name is declared; any other name stays in the
// reply as text. These are the names the prompts use and the model expects.
describe("file tools", () => {
    it("are declared as read_file and write_file", () => {
        expect(sharedTools.map((t: any) => t.name)).toEqual(expect.arrayContaining(["read_file", "write_file"]));
    });
});
