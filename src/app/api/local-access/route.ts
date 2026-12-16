import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { accessCookie, accessDuration, createAccessSession } from "@/lib/local-access";

export async function POST(request: Request) {
  const configuredCode = process.env.V3_INVITE_CODE;
  if (!configuredCode) return NextResponse.json({ error: "Accès non configuré." }, { status: 503 });
  const body = await request.json().catch(() => null);
  const code = typeof body?.code === "string" ? Buffer.from(body.code.trim()) : Buffer.alloc(0);
  const expected = Buffer.from(configuredCode);

  if (code.length !== expected.length || !timingSafeEqual(code, expected)) {
    return NextResponse.json({ error: "Code incorrect." }, { status: 403 });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(accessCookie, await createAccessSession(), {
    httpOnly: true, secure: process.env.VERCEL === "1", sameSite: "strict", path: "/", maxAge: accessDuration
  });
  return response;
}
