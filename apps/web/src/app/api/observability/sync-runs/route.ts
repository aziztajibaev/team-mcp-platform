import { NextResponse } from "next/server";
import { getPool, recentSyncRuns } from "@team-mcp/db";

export async function GET() {
  try {
    const rows = await recentSyncRuns(getPool(), 50);
    return NextResponse.json(rows, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
