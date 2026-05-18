import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getPool, revokeSessionByToken } from "@team-mcp/db";
import { SESSION_COOKIE_NAME } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const noStoreHeaders = {
  "Cache-Control": "no-store, no-cache, max-age=0, must-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

export async function POST() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    await revokeSessionByToken(getPool(), token);
  }
  const res = NextResponse.json({ ok: true }, { headers: noStoreHeaders });
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
