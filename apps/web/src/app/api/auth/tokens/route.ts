import { NextResponse } from "next/server";
import { z } from "zod";
import { createUserApiToken, getPool, listUserApiTokens } from "@team-mcp/db";
import { requireSessionUser } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const noStoreHeaders = {
  "Cache-Control": "no-store, no-cache, max-age=0, must-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

const postSchema = z.object({
  name: z.string().min(1).max(120).trim(),
});

export async function GET(request: Request) {
  const auth = await requireSessionUser(request);
  if (auth instanceof NextResponse) {
    return auth;
  }
  const rows = await listUserApiTokens(getPool(), auth.userId);
  return NextResponse.json({ tokens: rows }, { headers: noStoreHeaders });
}

export async function POST(request: Request) {
  const auth = await requireSessionUser(request);
  if (auth instanceof NextResponse) {
    return auth;
  }
  try {
    const body = postSchema.parse(await request.json());
    const pool = getPool();
    const client = await pool.connect();
    let out: { id: string; plaintext: string; prefix: string };
    try {
      out = await createUserApiToken(client, { userId: auth.userId, name: body.name });
    } finally {
      client.release();
    }
    return NextResponse.json({
      id: out.id,
      name: body.name,
      token: out.plaintext,
      prefix: out.prefix,
      hint: "Token faqat bir marta ko‘rsatiladi. `Authorization: Bearer ...` da yuboring.",
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
