"use client";

import { Conversation, ConversationMeta } from "./types";

const BASE_KEYS = {
  conversations: "profai.conversations",
  activeId: "profai.activeId",
} as const;

function keyFor(username: string | null, base: string) {
  return username ? `${base}.${username}` : base;
}

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function currentUser(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("profai.username");
}

export function loadConversations(): Conversation[] {
  if (typeof window === "undefined") return [];
  const k = keyFor(currentUser(), BASE_KEYS.conversations);
  return safeParse<Conversation[]>(localStorage.getItem(k), []);
}

export function saveConversations(conversations: Conversation[]): void {
  if (typeof window === "undefined") return;
  const k = keyFor(currentUser(), BASE_KEYS.conversations);
  localStorage.setItem(k, JSON.stringify(conversations));
}

export function loadActiveId(): string | null {
  if (typeof window === "undefined") return null;
  const k = keyFor(currentUser(), BASE_KEYS.activeId);
  return localStorage.getItem(k);
}

export function saveActiveId(id: string | null): void {
  if (typeof window === "undefined") return;
  const k = keyFor(currentUser(), BASE_KEYS.activeId);
  if (id) localStorage.setItem(k, id);
  else localStorage.removeItem(k);
}

export function upsertConversation(conversations: Conversation[], updated: Conversation): Conversation[] {
  const index = conversations.findIndex((c) => c.id === updated.id);
  const list = [...conversations];
  if (index >= 0) list[index] = updated;
  else list.unshift(updated);
  saveConversations(list);
  return list;
}

export function removeConversation(conversations: Conversation[], id: string): Conversation[] {
  const list = conversations.filter((c) => c.id !== id);
  saveConversations(list);
  return list;
}

export function renameConversation(conversations: Conversation[], id: string, title: string): Conversation[] {
  const list = conversations.map((c) => (c.id === id ? { ...c, title, updatedAt: Date.now() } : c));
  saveConversations(list);
  return list;
}

export function toMeta(conv: Conversation): ConversationMeta {
  const { id, title, model, systemPrompt, createdAt, updatedAt, threadId } = conv;
  return { id, title, model, systemPrompt, createdAt, updatedAt, threadId };
}


