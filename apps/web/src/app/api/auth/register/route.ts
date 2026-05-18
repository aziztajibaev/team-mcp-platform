import { NextResponse } from "next/server";
import { z } from "zod";
import {
  claimDefaultTeamIfUnowned,
  countUsers,
  createSessionToken,
  getPool,
  hashPassword,
  insertUser,
} from "@team-mcp/db";
import { SESSION_COOKIE_NAME } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const noStoreHeaders = {
  "Cache-Control": "no-store, no-cache, max-age=0, must-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

const bodySchema = z.object({
  username: z.string().min(2).max(64).trim(),
  password: z.string().min(8).max(200),
});

export async function POST(request: Request) {
  try {
    const n = await countUsers(getPool());
    const allow =
      n === 0 || process.env.ALLOW_PUBLIC_REGISTRATION?.trim().toLowerCase() === "true";
    if (!allow) {
      return NextResponse.json(
        {
          error: "Ro‘yxatdan o‘tish yopiq",
          hint: "ALLOW_PUBLIC_REGISTRATION=true yoki birinchi foydalanuvchi",
          code: "REGISTRATION_CLOSED",
        },
        { status: 403, headers: noStoreHeaders }
      );
    }
    const body = bodySchema.parse(await request.json());
    const pool = getPool();
    const client = await pool.connect();
    let token: string;
    try {
      await client.query("BEGIN");
      const passwordHash = hashPassword(body.password);
      const userId = await insertUser(client, {
        username: body.username,
        passwordHash,
      });
      if (n === 0) {
        await claimDefaultTeamIfUnowned(client, userId);
      }
      token = await createSessionToken(client, { userId });
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      const msg = e instanceof Error ? e.message : String(e);
      if (/UNIQUE|unique/i.test(msg)) {
        return NextResponse.json({ error: "Bu login band" }, { status: 409, headers: noStoreHeaders });
      }
      throw e;
    } finally {
      client.release();
    }
    const res = NextResponse.json({ ok: true }, { headers: noStoreHeaders });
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
