import { NextRequest, NextResponse } from "next/server";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { hash } from "bcryptjs";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const { username, password } = (await req.json()) as { username: string; password: string };
  if (!username || !password) return NextResponse.json({ error: "Missing credentials" }, { status: 400 });
  const dir = path.join(process.cwd(), "data");
  const file = path.join(dir, "users.json");
  await mkdir(dir, { recursive: true });
  let users: Record<string, { hash: string }> = {};
  try { users = JSON.parse(await readFile(file, "utf8")); } catch {}
  if (users[username]) return NextResponse.json({ error: "User exists" }, { status: 409 });
  users[username] = { hash: await hash(password, 10) };
  await writeFile(file, JSON.stringify(users, null, 2));
  return NextResponse.json({ ok: true });
}


