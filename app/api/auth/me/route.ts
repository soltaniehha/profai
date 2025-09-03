import { NextRequest, NextResponse } from "next/server";
import { verifySession } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const token = req.cookies.get("session")?.value;
  if (!token) return NextResponse.json({ error: "not_authenticated" }, { status: 401 });
  const username = await verifySession(token);
  if (!username) return NextResponse.json({ error: "not_authenticated" }, { status: 401 });
  return NextResponse.json({ username });
}


