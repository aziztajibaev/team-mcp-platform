import { NextResponse } from "next/server";
import { getPool, getResolvedDatabasePath } from "@team-mcp/db";

/**
 * SQLite tayyorligini tekshirish (jadval bor-yo‘qligi). Admin sahifasida foydalanuvchiga aniq ko‘rsatma berish uchun.
 */
export async function GET() {
  const databasePath = getResolvedDatabasePath();
  try {
    const pool = getPool();
    const { rows } = await pool.query<{ c: number }>(
      `SELECT COUNT(1) AS c FROM sqlite_master WHERE type = 'table' AND name = 'sources'`
    );
    const c = rows[0]?.c;
    const n = c === undefined || c === null ? 0 : typeof c === "bigint" ? Number(c) : Number(c);
    const ok = n === 1;
    if (!ok) {
      return NextResponse.json({
        ok: false,
        databasePath,
        error: "sources jadvali topilmadi (migratsiya qilinmagan bo‘lishi mumkin).",
        hint: "Loyiha ildizida terminalda: npm run db:migrate",
        code: "DB_SCHEMA_MISSING",
      });
    }
    return NextResponse.json({ ok: true, databasePath });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const missingTable = /no such table/i.test(msg);
    return NextResponse.json({
      ok: false,
      databasePath,
      error: msg,
      hint: missingTable ? "Loyiha ildizida terminalda: npm run db:migrate" : undefined,
      code: missingTable ? "DB_SCHEMA_MISSING" : "DB_ERROR",
    });
  }
}
