import { mkdir, appendFile } from "fs/promises";
import path from "path";

const LOG_DIR = path.join(process.cwd(), "logs");
const LOG_FILE = path.join(LOG_DIR, "api.log");

async function ensureLogDir() {
  try {
    await mkdir(LOG_DIR, { recursive: true });
  } catch {}
}

export async function logLine(event: string, data?: unknown) {
  try {
    await ensureLogDir();
    const ts = new Date().toISOString();
    const payload = data !== undefined ? JSON.stringify(data) : "";
    const line = `[${ts}] ${event}${payload ? " " + payload : ""}\n`;
    await appendFile(LOG_FILE, line, { encoding: "utf8" });
  } catch (err) {
    // Swallow logging errors in production
    console.warn("logLine error", err);
  }
}

export const LogPaths = { LOG_DIR, LOG_FILE } as const;


