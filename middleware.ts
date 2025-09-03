import { NextResponse, type NextRequest } from "next/server";
import { verifySession } from "@/lib/auth";

// Simple in-memory sliding window rate limiter per IP.
// For Vercel, this runs in a single region instance per request; acceptable basic example.

type Hit = { ts: number };
const WINDOW_MS = 60_000; // 1 minute
const MAX_REQ = 30; // 30 req/min per IP
const hitsByIp = new Map<string, Hit[]>();

function cleanup(ip: string, now: number) {
  const hits = hitsByIp.get(ip) || [];
  const filtered = hits.filter((h) => now - h.ts < WINDOW_MS);
  hitsByIp.set(ip, filtered);
}

export async function middleware(req: NextRequest) {
  // Auth guard for app routes
  const pathname = req.nextUrl.pathname;
  if (!pathname.startsWith("/api") && !pathname.startsWith("/_next") && pathname !== "/login" && pathname !== "/signup" && pathname !== "/favicon.ico") {
    const token = req.cookies.get("session")?.value;
    const username = token ? await verifySession(token) : null;
    if (!username) {
      const url = req.nextUrl.clone();
      url.pathname = "/login";
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }
  if (!pathname.startsWith("/api/")) return NextResponse.next();
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    (req as any).geo?.ip ||
    "0.0.0.0";
  const now = Date.now();
  cleanup(ip, now);
  const list = hitsByIp.get(ip) || [];
  if (list.length >= MAX_REQ) {
    const resetMs = Math.max(0, WINDOW_MS - (now - (list[0]?.ts || now)));
    return new NextResponse("Rate limit exceeded", {
      status: 429,
      headers: {
        "Retry-After": String(Math.ceil(resetMs / 1000)),
      },
    });
  }
  list.push({ ts: now });
  hitsByIp.set(ip, list);
  return NextResponse.next();
}

export const config = {
  // Run on all pages to enforce auth, and on API for rate limit
  matcher: [
    "/((?!_next/|favicon.ico|login).*)",
    "/api/:path*",
  ],
};


