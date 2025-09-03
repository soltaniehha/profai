import { SignJWT, jwtVerify } from "jose";

const secret = (process.env.AUTH_SECRET || "development-secret-please-change").padEnd(32, "0");
const encoder = new TextEncoder();

export async function signSession(username: string): Promise<string> {
  const token = await new SignJWT({ sub: username })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(encoder.encode(secret));
  return token;
}

export async function verifySession(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, encoder.encode(secret));
    return (payload.sub as string) || null;
  } catch {
    return null;
  }
}


