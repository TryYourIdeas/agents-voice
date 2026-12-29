import { recipeModelSettings } from "./model.ts";
import { describe, it, expect } from "vitest";
import { extractText } from "./model.ts";

describe("extractText", () => {
    it("joins streamed text blocks without adding anything, and drops thinking", () => {
        const content = [{ type: "thinking" }, { type: "text", text: '{"a' }, { type: "text", text: '":1}' }];
        expect(extractText(content)).toBe('{"a":1}');
    });
});

describe("recipeModelSettings", () => {
    const off = { chat_template_kwargs: { enable_thinking: false } };

    it("caps the reply, and switches the reasoning of a local model off", () => {
        expect(recipeModelSettings({ ANTHROPIC_BASE_URL: "http://host:1235" })).toEqual({ maxTokens: 4000, invocationKwargs: off });
    });

    it("sends no unknown parameter to the Anthropic API, and keeps the reasoning when asked", () => {
        expect(recipeModelSettings({})).toEqual({ maxTokens: 4000 });
        expect(recipeModelSettings({ ANTHROPIC_BASE_URL: "http://host:1235", JOBS_MODEL_REASONING: "true" })).toEqual({ maxTokens: 4000 });
    });
});
