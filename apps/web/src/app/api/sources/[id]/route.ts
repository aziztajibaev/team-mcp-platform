import { NextResponse } from "next/server";
import { z } from "zod";
import {
  deleteSourceById,
  getPool,
  getSourceById,
  getTeamById,
  insertAuditEvent,
  updateSource,
} from "@team-mcp/db";
import { requireTeamEdit, requireTeamRead } from "@/lib/admin-auth";

const patchSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  tags: z.array(z.string()).optional(),
  config: z.record(z.string(), z.unknown()).optional(),
});

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const pool = getPool();
  const source = await getSourceById(pool, id);
  if (!source) {
    return NextResponse.json({ error: "Manba topilmadi" }, { status: 404 });
  }
  const team = await getTeamById(pool, source.team_id);
  if (!team) {
    return NextResponse.json({ error: "Server topilmadi" }, { status: 404 });
  }
  const denied = await requireTeamRead(request, team);
  if (denied) {
    return denied;
  }
  return NextResponse.json({
    id: source.id,
    name: source.name,
    type: source.type,
    teamId: source.team_id,
    serverSlug: team.slug,
    config: source.config,
    tags: source.tags,
    createdAt: source.created_at.toISOString(),
    updatedAt: source.updated_at.toISOString(),
  });
}

export async function PATCH(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const pool = getPool();
  const source = await getSourceById(pool, id);
  if (!source) {
    return NextResponse.json({ error: "Manba topilmadi" }, { status: 404 });
  }
  const team = await getTeamById(pool, source.team_id);
  if (!team) {
    return NextResponse.json({ error: "Server topilmadi" }, { status: 404 });
  }
  const denied = await requireTeamEdit(request, team);
  if (denied) {
    return denied;
  }
  try {
    const body = patchSchema.parse(await request.json());
    if (
      body.name === undefined &&
      body.tags === undefined &&
      body.config === undefined
    ) {
      return NextResponse.json(
        { error: "name, tags yoki config dan kamida bittasini yuboring" },
        { status: 400 }
      );
    }
    const name = body.name ?? source.name;
    const tags = body.tags ?? source.tags;
    const config = body.config ?? source.config;
    const client = await pool.connect();
    try {
      await updateSource(client, { sourceId: id, name, tags, config });
      await insertAuditEvent(client, {
        kind: "web.source.update",
        actor: "web",
        payload: {
          teamId: team.id,
          serverSlug: team.slug,
          sourceId: id,
          name,
          tags,
        },
      });
    } finally {
      client.release();
    }
    const fresh = await getSourceById(pool, id);
    return NextResponse.json({ ok: true, source: fresh });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const pool = getPool();
  const source = await getSourceById(pool, id);
  if (!source) {
    return NextResponse.json({ error: "Manba topilmadi" }, { status: 404 });
  }
  const team = await getTeamById(pool, source.team_id);
  if (!team) {
    return NextResponse.json({ error: "Server topilmadi" }, { status: 404 });
  }
  const denied = await requireTeamEdit(request, team);
  if (denied) {
    return denied;
  }
  const client = await pool.connect();
  try {
    await deleteSourceById(client, id);
    await insertAuditEvent(client, {
      kind: "web.source.delete",
      actor: "web",
      payload: {
        teamId: team.id,
        serverSlug: team.slug,
        sourceId: id,
        name: source.name,
      },
    });
  } finally {
    client.release();
  }
  return NextResponse.json({ ok: true });
}
