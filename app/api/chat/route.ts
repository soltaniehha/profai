import { NextRequest } from "next/server";
import { ChatMessage } from "@/lib/types";
import { logLine } from "@/lib/logger";
import { verifySession } from "@/lib/auth";
import { appendChatMessage, ensureConversationMeta, ensureUserChatFolder } from "@/lib/chat-logger";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const token = req.cookies.get("session")?.value;
    const username = token ? await verifySession(token) : null;
    if (!username) return new Response("Unauthorized", { status: 401 });

    const { messages, threadId, conversationId, conversationTitle } = (await req.json()) as {
      messages: ChatMessage[];
      threadId?: string | null;
      conversationId?: string;
      conversationTitle?: string;
    };
    await logLine("request.start", { threadId, messagesLen: messages?.length ?? 0 });
    const conversationFolder = `${conversationTitle || "conversation"}${conversationId ? `__${conversationId}` : ""}`;
    await ensureUserChatFolder(username);
    // Initialize metadata on first touch (no overwrite if exists)
    const createdAt = messages && messages.length > 0 ? Math.min(...messages.map((m) => m.createdAt)) : Date.now();
    await ensureConversationMeta(username, conversationFolder, {
      id: conversationId || "unknown",
      title: conversationTitle || "conversation",
      createdAt,
    });

    let baseUrl = process.env.GPT_API_BASE_URL as string;
    const apiKey = process.env.GPT_API_KEY as string;
    const assistantId = process.env.ASSISTANT_ID as string;
    if (!baseUrl || !apiKey || !assistantId) {
      await logLine("env_missing", { baseUrl: !!baseUrl, apiKey: !!apiKey, assistantId: !!assistantId });
      return new Response("Missing env", { status: 500 });
    }
    // Ensure trailing slash so relative paths keep the /v1 segment
    if (!baseUrl.endsWith("/")) baseUrl = baseUrl + "/";

    // Helpers
    const join = (base: string, path: string) => {
      const b = base.replace(/\/+$/, "");
      const p = path.replace(/^\/+/, "");
      return `${b}/${p}`;
    };
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      "OpenAI-Beta": "assistants=v2",
    } as const;
    const encoder = new TextEncoder();

    // Ensure thread exists or create
    let threadIdLocal = threadId ?? null;
    if (!threadIdLocal) {
      await logLine("threads.create.request", { url: join(baseUrl, "threads") });
      const th = await fetch(join(baseUrl, "threads"), { method: "POST", headers, body: JSON.stringify({}) });
      if (!th.ok) {
        const errText = await th.text();
        await logLine("threads.create.error", { status: th.status, errText });
        return new Response(errText || "Failed to create thread", { status: th.status });
      }
      const thJson = (await th.json()) as { id: string };
      threadIdLocal = thJson.id;
      await logLine("threads.create.success", { threadId: threadIdLocal });
    }

    // Add only the newest user message to the thread to avoid duplicating history
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (lastUser && lastUser.content.trim().length > 0) {
      // Log the user message
      await appendChatMessage(username, conversationFolder, {
        id: lastUser.id,
        role: "user",
        content: lastUser.content,
        createdAt: lastUser.createdAt,
      });

      const url = join(baseUrl, `threads/${threadIdLocal}/messages`);
      await logLine("messages.create.request", { url, threadId: threadIdLocal, contentLen: lastUser.content.length });
      const msgResp = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({
          role: "user",
          content: [
            {
              type: "text",
              text: lastUser.content,
            },
          ],
        }),
      });
      if (!msgResp.ok) {
        const errText = await msgResp.text();
        await logLine("messages.create.error", { status: msgResp.status, errText });
        return new Response(errText || "Failed to add message", { status: msgResp.status });
      }
      await logLine("messages.create.success", { threadId: threadIdLocal });
    }

    // Create a run
    await logLine("runs.create.request", { url: join(baseUrl, `threads/${threadIdLocal}/runs`), threadId: threadIdLocal });
    const runResp = await fetch(join(baseUrl, `threads/${threadIdLocal}/runs`), {
      method: "POST",
      headers,
      body: JSON.stringify({ assistant_id: assistantId }),
    });
    if (!runResp.ok) {
      const errText = await runResp.text();
      await logLine("runs.create.error", { status: runResp.status, errText });
      return new Response(errText || "Failed to create run", { status: runResp.status });
    }
    const run = (await runResp.json()) as { id: string; status: string };
    await logLine("runs.create.success", { runId: run.id, threadId: threadIdLocal });

    // Stream response via polling loop and emitting normalized SSE deltas
    const stream = new ReadableStream({
      async start(controller) {
        controller.enqueue(encoder.encode("event: open\n\n"));
        try {
          let done = false;
          let finalAssistantText = "";
          while (!done) {
            // Check run status
            const statusUrl = join(baseUrl, `threads/${threadIdLocal}/runs/${run.id}`);
            await logLine("runs.retrieve.request", { url: statusUrl });
            const statusResp = await fetch(statusUrl, {
              headers,
            });
            if (!statusResp.ok) throw new Error("Run status failed");
            const statusJson = (await statusResp.json()) as { status: string };
            if (statusJson.status === "completed" || statusJson.status === "requires_action" || statusJson.status === "failed" || statusJson.status === "cancelled" || statusJson.status === "expired") {
              done = true;
            } else {
              await new Promise((r) => setTimeout(r, 700));
              continue;
            }

            // Fetch messages
            const listUrl = join(baseUrl, `threads/${threadIdLocal}/messages?order=desc&limit=10`);
            await logLine("messages.list.request", { url: listUrl });
            const listResp = await fetch(listUrl, {
              headers,
            });
            if (!listResp.ok) throw new Error("Messages fetch failed");
            const listJson = (await listResp.json()) as { data: Array<{ role: string; content: Array<{ type: string; text?: { value: string } }> }> };
            const assistantMsgs = listJson.data.filter((m) => m.role === "assistant");
            const latest = assistantMsgs[0];
            const text = latest?.content?.map((c) => (c.type === "text" ? c.text?.value ?? "" : "")).join("\n");
            if (text && text.length > 0) {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ content: text, threadId: threadIdLocal })}\n\n`));
              await logLine("messages.list.delta", { emittedLen: text.length });
              finalAssistantText = text;
            }
          }
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true, threadId: threadIdLocal })}\n\n`));
          await logLine("run.completed", { threadId: threadIdLocal });
          // Log the final assistant message once
          try {
            const lastAssistantFromClient = [...messages].reverse().find((m) => m.role === "assistant");
            await appendChatMessage(username, conversationFolder, {
              id: lastAssistantFromClient?.id || `assistant-${Date.now()}`,
              role: "assistant",
              content: finalAssistantText,
              createdAt: Date.now(),
            });
          } catch {}
        } catch (err) {
          await logLine("stream.error", { err: String(err) });
          controller.error(err);
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (e: unknown) {
    const err = e as { status?: number } | undefined;
    const status = err?.status === 401 || err?.status === 403 ? (err.status as number) : 500;
    return new Response("Bad request", { status });
  }
}


