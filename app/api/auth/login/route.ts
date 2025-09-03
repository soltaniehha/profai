import { NextRequest, NextResponse } from "next/server";
import { signSession } from "@/lib/auth";
import { ensureUserChatFolder } from "@/lib/chat-logger";
import { compare } from "bcryptjs";
import { readFile } from "fs/promises";
import path from "path";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const { username, password } = (await req.json()) as { username: string; password: string };
  if (!username || !password) {
    return NextResponse.json({ error: "Missing credentials" }, { status: 400 });
  }
  const file = path.join(process.cwd(), "data", "users.json");
  let users: Record<string, { hash: string }> = {};
  try {
    const raw = await readFile(file, "utf8");
    users = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "User store not initialized" }, { status: 500 });
  }
  const user = users[username];
  if (!user) return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
  const ok = await compare(password, user.hash);
  if (!ok) return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
  const jwt = await signSession(username);
  const res = NextResponse.json({ ok: true, username });
  // Session cookie (no maxAge) so a fresh browser session requires login again
  res.cookies.set("session", jwt, { httpOnly: true, sameSite: "lax", secure: true, path: "/" });
  try {
    await ensureUserChatFolder(username);
  } catch {}
  return res;
}


