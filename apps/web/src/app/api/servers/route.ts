import { NextResponse } from "next/server";
import { createTeamBodySchema } from "@team-mcp/shared";
import {
  getPool,
  insertAuditEvent,
  insertTeam,
  listTeams,
  listTeamsVisibleToUser,
} from "@team-mcp/db";
import { legacyApiKeyMatches, resolveSessionUserId } from "@/lib/admin-auth";

/** Nashr qilingan ro‘yxat har doim yangi bo‘lsin (keshsiz) */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const legacy = legacyApiKeyMatches(request);
    const userId = await resolveSessionUserId(request);
    const rows = legacy
      ? await listTeams(getPool())
      : await listTeamsVisibleToUser(getPool(), userId);
    return NextResponse.json(rows);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/no such table|no such column/i.test(msg)) {
      return NextResponse.json(
        {
          error: "Ma'lumotlar bazasi jadvallari topilmadi yoki eskirgan.",
          hint: "Loyiha ildizida: npm run db:migrate",
          code: "DB_SCHEMA_MISSING",
        },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const userId = await resolveSessionUserId(request);
  const legacy = legacyApiKeyMatches(request);
  if (!userId && !legacy) {
    return NextResponse.json(
      {
        error: "Kirish talab qilinadi",
        hint: "Login qiling yoki .env dagi API kalitini yuboring.",
        code: "AUTH_REQUIRED",
      },
      { status: 401 }
    );
  }
  try {
    const body = createTeamBodySchema.parse(await request.json());
    const pool = getPool();
    const client = await pool.connect();
    try {
      const id = await insertTeam(client, {
        slug: body.slug,
        displayName: body.displayName,
        ownerUserId: userId ?? null,
      });
      await insertAuditEvent(client, {
        kind: "web.server.create",
        actor: userId ? `user:${userId}` : "legacy-api-key",
        payload: { teamId: id, serverSlug: body.slug, displayName: body.displayName },
      });
      return NextResponse.json({ id, slug: body.slug });
    } finally {
      client.release();
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/UNIQUE|unique/i.test(msg)) {
      return NextResponse.json({ error: "Bu slug allaqachon band" }, { status: 409 });
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
