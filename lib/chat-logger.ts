import { appendFile, mkdir, writeFile, stat } from "fs/promises";
import path from "path";

const CHAT_HISTORY_DIR = path.join(process.cwd(), "logs", "chat_history");

function sanitize(segment: string): string {
  return segment.replace(/[^a-zA-Z0-9._-]/g, "_");
}

async function ensureDir(dir: string): Promise<void> {
  try {
    await mkdir(dir, { recursive: true });
  } catch {}
}

export async function ensureConversationMeta(
  username: string,
  conversationFolder: string,
  meta: Record<string, unknown>
): Promise<void> {
  const userDir = path.join(CHAT_HISTORY_DIR, sanitize(username));
  const convDir = path.join(userDir, sanitize(conversationFolder));
  await ensureDir(convDir);
  const metaPath = path.join(convDir, "meta.json");
  try {
    await stat(metaPath);
    // Meta already exists; do not overwrite
    return;
  } catch {
    await writeFile(metaPath, JSON.stringify(meta, null, 2), { encoding: "utf8" });
  }
}

export interface ChatLogMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  createdAt?: number;
}

export async function appendChatMessage(
  username: string,
  conversationFolder: string,
  message: ChatLogMessage
): Promise<void> {
  const userDir = path.join(CHAT_HISTORY_DIR, sanitize(username));
  const convDir = path.join(userDir, sanitize(conversationFolder));
  await ensureDir(convDir);
  const filePath = path.join(convDir, "messages.jsonl");
  const ts = message.createdAt ? new Date(message.createdAt).toISOString() : new Date().toISOString();
  const line = JSON.stringify({ ts, ...message }) + "\n";
  try {
    await appendFile(filePath, line, { encoding: "utf8" });
  } catch {}
}

export const ChatHistoryPaths = { CHAT_HISTORY_DIR } as const;

export async function ensureUserChatFolder(username: string): Promise<void> {
  const userDir = path.join(CHAT_HISTORY_DIR, sanitize(username));
  await ensureDir(userDir);
}


