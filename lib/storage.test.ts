import { describe, it, expect, beforeEach } from "vitest";
import { loadConversations, saveConversations, upsertConversation } from "./storage";
import { Conversation } from "./types";

function sampleConv(id: string): Conversation {
  return {
    id,
    title: `Chat ${id}`,
    model: "m",
    systemPrompt: "s",
    createdAt: 0,
    updatedAt: 0,
    messages: [],
  };
}

describe("storage", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("saves and loads conversations", () => {
    const list = [sampleConv("1")];
    saveConversations(list);
    const got = loadConversations();
    expect(got.length).toBe(1);
    expect(got[0].id).toBe("1");
  });

  it("upserts conversations", () => {
    const a = sampleConv("a");
    const b = sampleConv("b");
    let list: Conversation[] = [];
    list = upsertConversation(list, a);
    expect(list[0].id).toBe("a");
    list = upsertConversation(list, b);
    expect(list[0].id).toBe("b");
  });
});


