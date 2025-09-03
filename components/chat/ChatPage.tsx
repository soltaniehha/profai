"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Trash2, Pencil, MessageSquare, Moon, Sun, RotateCcw, Square, LogOut } from "lucide-react";
import { loadActiveId, loadConversations, removeConversation, renameConversation, saveActiveId, upsertConversation } from "@/lib/storage";
import { ChatMessage, Conversation } from "@/lib/types";
import { useTheme } from "next-themes";
import { toast, Toaster } from "sonner";
import ReactMarkdown from "react-markdown";
import type { Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism";

function uid() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function formatETTitle(ts: number): string {
  const dt = new Date(ts);
  const parts = new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "America/New_York",
  }).formatToParts(dt);
  const by = (t: string) => parts.find((p) => p.type === t)?.value || "";
  const month = by("month");
  const day = by("day");
  const year = by("year");
  const hour = by("hour");
  const minute = by("minute");
  const period = (by("dayPeriod") || "").toUpperCase();
  return `${month} ${day}, ${year} ${hour}:${minute} ${period} ET`;
}

function createEmptyConversation(): Conversation {
  const id = uid();
  const now = Date.now();
  return {
    id,
    title: formatETTitle(now),
    model: process.env.NEXT_PUBLIC_DEFAULT_MODEL || "my-gpt-model",
    systemPrompt: "You are a helpful assistant.",
    threadId: undefined,
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

export function ChatPage() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [abortController, setAbortController] = useState<AbortController | null>(null);
  const { theme, setTheme } = useTheme();
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const list = loadConversations();
    setConversations(list);
    const a = loadActiveId() ?? list[0]?.id ?? null;
    setActiveId(a);
    if (!a && list.length === 0) {
      const empty = createEmptyConversation();
      const next = upsertConversation([], empty);
      setConversations(next);
      setActiveId(empty.id);
      saveActiveId(empty.id);
    }
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeId, conversations]);

  const active = useMemo(() => conversations.find((c) => c.id === activeId) ?? null, [conversations, activeId]);

  function setActive(convId: string | null) {
    setActiveId(convId);
    saveActiveId(convId);
  }

  function handleNewChat() {
    const conv = createEmptyConversation();
    const next = upsertConversation(conversations, conv);
    setConversations(next);
    setActive(conv.id);
  }

  function handleRename(id: string) {
    const title = prompt("Rename conversation:");
    if (!title) return;
    const next = renameConversation(conversations, id, title);
    setConversations(next);
  }

  function handleDelete(id: string) {
    const ok = confirm("Delete this conversation?");
    if (!ok) return;
    const next = removeConversation(conversations, id);
    setConversations(next);
    if (activeId === id) {
      const fallback = next[0]?.id ?? null;
      setActive(fallback);
    }
  }

  async function sendMessage() {
    if (!active) return;
    const content = input.trim();
    if (!content) return;
    const userMsg: ChatMessage = { id: uid(), role: "user", content, createdAt: Date.now() };
    const draftAssistant: ChatMessage = { id: uid(), role: "assistant", content: "", createdAt: Date.now() };
    const updated: Conversation = {
      ...active,
      updatedAt: Date.now(),
      messages: [...active.messages, userMsg, draftAssistant],
    };
    const next = upsertConversation(conversations, updated);
    setConversations(next);
    setInput("");

    const controller = new AbortController();
    setAbortController(controller);
    setIsStreaming(true);
    try {
      const resp = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: updated.messages,
          systemPrompt: updated.systemPrompt,
          threadId: updated.threadId ?? null,
          conversationId: updated.id,
          conversationTitle: updated.title,
        }),
        signal: controller.signal,
      });
      if (resp.status === 401 || resp.status === 403) {
        toast.error("Unauthorized. Check server API key.");
        setIsStreaming(false);
        return;
      }
      if (!resp.ok || !resp.body) {
        const text = await resp.text();
        toast.error(text || `HTTP ${resp.status}`);
        setIsStreaming(false);
        return;
      }
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let assistantText = "";
      let returnedThreadId: string | undefined;
      let buffer = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let sepIndex = buffer.indexOf("\n\n");
        while (sepIndex !== -1) {
          const event = buffer.slice(0, sepIndex).trim();
          buffer = buffer.slice(sepIndex + 2);
          sepIndex = buffer.indexOf("\n\n");
          if (!event) continue;
          if (event.startsWith("data:")) {
            const data = event.slice(5).trim();
            if (data === "[DONE]") continue;
            try {
              const json = JSON.parse(data) as { content?: string; threadId?: string; done?: boolean };
              if (json.threadId) returnedThreadId = json.threadId;
              if (json.content) assistantText = json.content; // server sends the latest full text snapshot
            } catch {}
          }
        }
        // update in place (functional update to avoid losing history)
        setConversations((prev) => {
          const current = prev.find((c) => c.id === updated.id) ?? updated;
          const newMessages = current.messages.map((m) => (m.id === draftAssistant.id ? { ...m, content: assistantText } : m));
          const merged: Conversation = { ...current, threadId: returnedThreadId ?? current.threadId, messages: newMessages, updatedAt: Date.now() };
          return upsertConversation(prev, merged);
        });
      }
    } catch (e: unknown) {
      const err = e as { name?: string } | undefined;
      if (err?.name === "AbortError") {
        toast.message("Generation stopped");
      } else {
        toast.error("Request failed");
      }
    } finally {
      setIsStreaming(false);
      setAbortController(null);
    }
  }

  function handleStop() {
    abortController?.abort();
  }

  async function regenerate() {
    if (!active) return;
    const msgs = [...active.messages];
    // Remove last assistant message if empty
    if (msgs.length > 0 && msgs[msgs.length - 1].role === "assistant") {
      msgs.pop();
    }
    const updated = { ...active, messages: msgs } as Conversation;
    const next = upsertConversation(conversations, updated);
    setConversations(next);
    setActive(updated.id);
    setTimeout(sendMessage, 0);
  }

  return (
    <div className="h-dvh w-full grid grid-cols-[260px_1fr] md:grid-cols-[300px_1fr] bg-background text-foreground">
      <Toaster richColors position="top-right" />
      {/* Sidebar */}
      <aside className="border-r border-black/10 dark:border-white/10 p-3 flex flex-col gap-3 min-w-0">
        <div className="flex items-center justify-between">
          <button
            className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-black/5 dark:hover:bg-white/10"
            onClick={handleNewChat}
          >
            <Plus className="h-4 w-4" /> New chat
          </button>
          <div className="flex items-center gap-2">
            <button
              className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-black/5 dark:hover:bg-white/10"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              aria-label="Toggle theme"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-black/5 dark:hover:bg-white/10"
              onClick={async () => {
                await fetch("/api/auth/logout", { method: "POST" });
                localStorage.removeItem("profai.username");
                window.location.href = "/login";
              }}
            >
              <LogOut className="h-4 w-4" /> Logout
            </button>
          </div>
        </div>
        <div className="overflow-auto flex-1 space-y-1">
          {conversations.map((c) => (
            <div
              key={c.id}
              role="button"
              tabIndex={0}
              className={`group w-full text-left px-3 py-2 rounded-md border flex items-center justify-between hover:bg-black/5 dark:hover:bg-white/10 ${
                c.id === activeId ? "bg-black/5 dark:bg-white/10" : ""
              }`}
              onClick={() => setActive(c.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setActive(c.id);
                }
              }}
            >
              <span className="truncate flex items-center gap-2 text-sm"><MessageSquare className="h-4 w-4" /> {c.title}</span>
              <span className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-2">
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(e) => (e.stopPropagation(), handleRename(c.id))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      e.stopPropagation();
                      handleRename(c.id);
                    }
                  }}
                  aria-label="Rename"
                  className="inline-flex items-center justify-center h-6 w-6 rounded hover:bg-black/10 dark:hover:bg-white/10"
                >
                  <Pencil className="h-4 w-4" />
                </span>
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(e) => (e.stopPropagation(), handleDelete(c.id))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      e.stopPropagation();
                      handleDelete(c.id);
                    }
                  }}
                  aria-label="Delete"
                  className="inline-flex items-center justify-center h-6 w-6 rounded hover:bg-black/10 dark:hover:bg-white/10"
                >
                  <Trash2 className="h-4 w-4" />
                </span>
              </span>
            </div>
          ))}
        </div>
        {/* Settings removed: assistant is pre-trained; no per-chat settings needed */}
      </aside>

      {/* Main */}
      <main className="flex flex-col h-dvh">
        <div className="border-b px-4 md:px-8 py-2 text-xs text-foreground/60">{active?.title || "New chat"}</div>
        <div className="flex-1 overflow-auto p-4 md:p-8">
          <div className="w-full">
          {!active || active.messages.length === 0 ? (
            <div className="h-full w-full grid place-items-center text-center text-foreground/60">
              <div className="space-y-2">
                <div className="text-2xl font-semibold">Welcome to ProfAI Chat</div>
                <div className="text-sm">Start a conversation or write a prompt below.</div>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {active.messages.map((m) => (
                <div key={m.id} className={`rounded-lg p-4 border ${m.role === "user" ? "bg-white/60 dark:bg-black/40" : "bg-transparent"}`}>
                  <div className="text-xs uppercase mb-2 text-foreground/60">{m.role}</div>
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      code: (props: unknown) => {
                        const { inline, className, children, ...rest } = (props as {
                          inline?: boolean;
                          className?: string;
                          children?: React.ReactNode;
                        }) ?? {};
                        const match = /language-(\w+)/.exec(className || "");
                        const code = String(children).replace(/\n$/, "");
                        if (inline) return <code className="bg-black/10 dark:bg-white/10 px-1 py-0.5 rounded" {...rest}>{children}</code>;
                        return (
                          <div className="relative group">
                            <button
                              className="absolute top-2 right-2 text-xs border rounded px-2 py-1 opacity-0 group-hover:opacity-100"
                              onClick={() => navigator.clipboard.writeText(code)}
                            >
                              Copy
                            </button>
                            <SyntaxHighlighter style={oneDark as unknown as Record<string, unknown>} language={match?.[1] || "tsx"} PreTag="div">
                              {code}
                            </SyntaxHighlighter>
                          </div>
                        );
                      },
                    } as Components}
                  >
                    {m.content}
                  </ReactMarkdown>
                </div>
              ))}
              <div ref={bottomRef} />
            </div>
          )}
            </div>
          </div>
        {/* Composer fixed at bottom, centered */}
        <div className="border-t p-3 md:p-4 bg-background/60 backdrop-blur sticky bottom-0">
          <div className="w-full">
            <div className="flex items-end gap-2">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                placeholder="Send a message..."
                className="flex-1 min-h-[60px] max-h-[180px] border rounded-md p-3 bg-transparent"
              />
              {!isStreaming ? (
                <button
                  onClick={sendMessage}
                  className="h-[44px] px-4 rounded-md border font-medium hover:bg-black/5 dark:hover:bg-white/10"
                >
                  Send
                </button>
              ) : (
                <button
                  onClick={handleStop}
                  className="h-[44px] px-4 rounded-md border font-medium hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center gap-2"
                >
                  <Square className="h-4 w-4" /> Stop
                </button>
              )}
              <button
                onClick={regenerate}
                className="h-[44px] px-3 rounded-md border font-medium hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center gap-2"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
            <div className="text-xs text-foreground/60 mt-2">Enter to send, Shift+Enter for new line</div>
          </div>
        </div>
      </main>
    </div>
  );
}


