import { NextResponse } from "next/server";
import { getPool, getUserPublicById } from "@team-mcp/db";
import { resolveSessionUserId } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const noStoreHeaders = {
  "Cache-Control": "no-store, no-cache, max-age=0, must-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

export async function GET(request: Request) {
  const userId = await resolveSessionUserId(request);
  if (!userId) {
    return NextResponse.json({ user: null }, { status: 200, headers: noStoreHeaders });
  }
  const user = await getUserPublicById(getPool(), userId);
  if (!user) {
    return NextResponse.json({ user: null }, { status: 200, headers: noStoreHeaders });
  }
  return NextResponse.json({ user }, { headers: noStoreHeaders });
}
