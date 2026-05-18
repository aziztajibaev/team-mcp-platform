import { NextResponse } from "next/server";
import { z } from "zod";
import { createSessionToken, getPool, getUserByUsername, verifyPassword } from "@team-mcp/db";
import { SESSION_COOKIE_NAME } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const noStoreHeaders = {
  "Cache-Control": "no-store, no-cache, max-age=0, must-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

const bodySchema = z.object({
  username: z.string().min(1).max(64).trim(),
  password: z.string().min(1).max(200),
});

export async function POST(request: Request) {
  try {
    const body = bodySchema.parse(await request.json());
    const row = await getUserByUsername(getPool(), body.username);
    if (!row || !verifyPassword(body.password, row.password_hash)) {
      return NextResponse.json(
        { error: "Login yoki parol noto‘g‘ri", code: "BAD_CREDENTIALS" },
        { status: 401, headers: noStoreHeaders }
      );
    }
    const pool = getPool();
    const client = await pool.connect();
    let token: string;
    try {
      token = await createSessionToken(client, { userId: row.id });
    } finally {
      client.release();
    }
    const res = NextResponse.json(
      { ok: true, userId: row.id, username: row.username },
      { headers: noStoreHeaders }
    );
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
      secure: process.env.NODE_ENV === "production",
    });
    return res;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 400, headers: noStoreHeaders });
  }
}
