import { NextRequest, NextResponse } from "next/server";
import { accessCookie, hasAccessSession } from "@/lib/local-access";

export async function middleware(request: NextRequest) {
  if (await hasAccessSession(request.cookies.get(accessCookie)?.value)) return NextResponse.next();
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Accès V3 requis." }, { status: 401 });
  }
  return NextResponse.redirect(new URL("/acces", request.url));
}

export const config = {
  matcher: ["/((?!acces$|api/local-access$|_next/static|_next/image|favicon.ico|icon.png|apple-icon.png).*)"]
};
