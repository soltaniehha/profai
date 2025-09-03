export type Role = "system" | "user" | "assistant";

export interface ChatMessage {
  id: string;
  role: Role;
  content: string;
  createdAt: number; // epoch ms
}

export interface ConversationMeta {
  id: string;
  title: string;
  model: string;
  systemPrompt?: string;
  threadId?: string; // Assistants API thread id
  createdAt: number;
  updatedAt: number;
}

export interface Conversation extends ConversationMeta {
  messages: ChatMessage[];
}

export interface ChatRequestDTO {
  model: string;
  messages: Array<{ role: Role; content: string }>;
  stream?: boolean;
}

export interface StreamChunkDTO {
  content?: string;
  done?: boolean;
  // Room for provider specific fields
  [key: string]: unknown;
}

export interface NonStreamResponseDTO {
  content: string;
}

export interface ProviderAdapter {
  mapMessagesToProvider(messages: ChatMessage[], systemPrompt?: string): ChatRequestDTO["messages"];
  buildRequestBody(model: string, messages: ChatRequestDTO["messages"], stream: boolean): unknown;
  extractDeltaFromSSE(jsonLine: unknown): StreamChunkDTO;
  extractContentFromNonStream(json: unknown): string;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetMs: number;
}


