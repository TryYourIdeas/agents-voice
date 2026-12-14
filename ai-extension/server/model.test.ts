import { describe, it, expect } from "vitest";
import { extractText } from "./model.ts";

describe("extractText", () => {
    it("joins streamed text blocks without adding anything, and drops thinking", () => {
        const content = [{ type: "thinking" }, { type: "text", text: '{"a' }, { type: "text", text: '":1}' }];
        expect(extractText(content)).toBe('{"a":1}');
    });
});
