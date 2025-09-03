import { describe, it, expect } from "vitest";
import { parseSSELines, concatenateTextFromChunks } from "./parser";

describe("parseSSELines", () => {
  it("extracts data lines", () => {
    const input = "id: 1\n\nevent: message\n\ndata: {\"content\":\"hi\"}\n\n";
    const lines = parseSSELines(input);
    expect(lines).toEqual(['{"content":"hi"}']);
  });
});

describe("concatenateTextFromChunks", () => {
  it("concats content fields", () => {
    const out = concatenateTextFromChunks([{ content: "a" }, { content: "b" }, {}]);
    expect(out).toBe("ab");
  });
});


