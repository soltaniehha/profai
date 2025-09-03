import { ChatMessage, ChatRequestDTO, ProviderAdapter, StreamChunkDTO } from "./types";

const BASE_URL = process.env.GPT_API_BASE_URL as string;
const API_KEY = process.env.GPT_API_KEY as string;
const DEFAULT_MODEL = process.env.DEFAULT_MODEL || "my-gpt-model";

export const defaultAdapter: ProviderAdapter = {
  mapMessagesToProvider(messages: ChatMessage[], systemPrompt?: string) {
    const result: ChatRequestDTO["messages"] = [];
    if (systemPrompt && systemPrompt.trim().length > 0) {
      result.push({ role: "system", content: systemPrompt });
    }
    for (const m of messages) {
      // Enforce roles as provider expects
      result.push({ role: m.role, content: m.content });
    }
    return result;
  },
  buildRequestBody(model: string, messages: ChatRequestDTO["messages"], stream: boolean) {
    return {
      model,
      messages,
      stream,
    } satisfies ChatRequestDTO;
  },
  extractDeltaFromSSE(jsonLine: unknown): StreamChunkDTO {
    if (typeof jsonLine !== "object" || jsonLine === null) return {};
    const anyJson = jsonLine as Record<string, unknown>;
    // Allow flexible field name: content or delta
    const content = (anyJson["content"] ?? (anyJson["delta"] as { content?: string } | undefined)?.content) as
      | string
      | undefined;
    const done = (anyJson["done"] as boolean | undefined) ?? false;
    return { content, done };
  },
  extractContentFromNonStream(json: unknown): string {
    if (typeof json !== "object" || json == null) return "";
    const anyJson = json as Record<string, unknown>;
    const content = anyJson["content"];
    return typeof content === "string" ? content : "";
  },
};

export async function providerFetchStream(
  userMessages: ChatMessage[],
  options: {
    systemPrompt?: string;
    model?: string;
    adapter?: ProviderAdapter;
    signal?: AbortSignal;
  } = {}
): Promise<Response> {
  const adapter = options.adapter ?? defaultAdapter;
  const model = options.model ?? DEFAULT_MODEL;
  if (!BASE_URL || !API_KEY) {
    throw new Error("Missing GPT_API_BASE_URL or GPT_API_KEY env vars");
  }
  const messages = adapter.mapMessagesToProvider(userMessages, options.systemPrompt);
  const body = adapter.buildRequestBody(model, messages, true);
  const url = new URL("/chat/completions", BASE_URL).toString();
  const resp = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${API_KEY}`,
    },
    body: JSON.stringify(body),
    signal: options.signal,
  });
  return resp;
}

export async function providerFetchOnce(
  userMessages: ChatMessage[],
  options: { systemPrompt?: string; model?: string; adapter?: ProviderAdapter } = {}
): Promise<string> {
  const adapter = options.adapter ?? defaultAdapter;
  const model = options.model ?? DEFAULT_MODEL;
  if (!BASE_URL || !API_KEY) {
    throw new Error("Missing GPT_API_BASE_URL or GPT_API_KEY env vars");
  }
  const messages = adapter.mapMessagesToProvider(userMessages, options.systemPrompt);
  const body = adapter.buildRequestBody(model, messages, false);
  const url = new URL("/chat/completions", BASE_URL).toString();
  const resp = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${API_KEY}`,
    },
    body: JSON.stringify(body),
  });
  if (resp.status === 401 || resp.status === 403) {
    const error = new Error("Unauthorized");
    (error as Error & { status?: number }).status = resp.status;
    throw error as Error & { status?: number };
  }
  if (!resp.ok) {
    throw new Error(`Provider error: ${resp.status}`);
  }
  const json = await resp.json();
  return adapter.extractContentFromNonStream(json);
}


