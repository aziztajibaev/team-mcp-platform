import { NextResponse } from "next/server";
import { getPool, revokeUserApiToken } from "@team-mcp/db";
import { requireSessionUser } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const noStoreHeaders = {
  "Cache-Control": "no-store, no-cache, max-age=0, must-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

type Ctx = { params: Promise<{ id: string }> };

export async function DELETE(request: Request, ctx: Ctx) {
  const auth = await requireSessionUser(request);
  if (auth instanceof NextResponse) {
    return auth;
  }
  const { id } = await ctx.params;
  const ok = await revokeUserApiToken(getPool(), { userId: auth.userId, tokenId: id });
  if (!ok) {
    return NextResponse.json({ error: "Token topilmadi" }, { status: 404, headers: noStoreHeaders });
  }
  return NextResponse.json({ ok: true }, { headers: noStoreHeaders });
}
