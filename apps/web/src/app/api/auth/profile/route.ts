import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getPool,
  getUserPublicById,
  hashPassword,
  updateUserPasswordHash,
  updateUserUsername,
} from "@team-mcp/db";
import { requireSessionUser } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const noStoreHeaders = {
  "Cache-Control": "no-store, no-cache, max-age=0, must-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

const patchSchema = z
  .object({
    username: z.string().min(2).max(64).trim().optional(),
    password: z.string().min(8).max(200).optional(),
  })
  .refine(body => body.username !== undefined || body.password !== undefined, {
    message: "username yoki password kerak",
  });

export async function PATCH(request: Request) {
  const auth = await requireSessionUser(request);
  if (auth instanceof NextResponse) {
    return auth;
  }
  try {
    const body = patchSchema.parse(await request.json());
    const pool = getPool();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      if (body.username !== undefined) {
        await updateUserUsername(client, {
          userId: auth.userId,
          username: body.username,
        });
      }
      if (body.password !== undefined) {
        await updateUserPasswordHash(client, {
          userId: auth.userId,
          passwordHash: hashPassword(body.password),
        });
      }
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      client.release();
    }
    const user = await getUserPublicById(pool, auth.userId);
    return NextResponse.json({ ok: true, user }, { headers: noStoreHeaders });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/UNIQUE|unique/i.test(msg)) {
      return NextResponse.json({ error: "Bu login band" }, { status: 409, headers: noStoreHeaders });
    }
    return NextResponse.json({ error: msg }, { status: 400, headers: noStoreHeaders });
  }
}
