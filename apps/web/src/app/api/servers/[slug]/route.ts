import { NextResponse } from "next/server";
import { z } from "zod";
import {
  DEFAULT_TEAM_SLUG,
  deleteTeamCascade,
  getPool,
  getTeamBySlug,
  insertAuditEvent,
  setTeamPublished,
  updateTeamDisplayName,
} from "@team-mcp/db";
import { requireTeamOwner } from "@/lib/admin-auth";

const patchSchema = z
  .object({
    displayName: z.string().min(1).max(200).optional(),
    isPublished: z.boolean().optional(),
  })
  .refine(b => b.displayName !== undefined || b.isPublished !== undefined, {
    message: "displayName yoki isPublished kerak",
  });

type Ctx = { params: Promise<{ slug: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  const { slug: raw } = await ctx.params;
  const slug = decodeURIComponent(raw);
  const pool = getPool();
  const team = await getTeamBySlug(pool, slug);
  if (!team) {
    return NextResponse.json({ error: "Server topilmadi" }, { status: 404 });
  }
  return NextResponse.json({
    id: team.id,
    slug: team.slug,
    displayName: team.display_name,
    isPublished: team.is_published,
    ownerUserId: team.owner_user_id,
    createdAt: team.created_at.toISOString(),
  });
}

export async function PATCH(request: Request, ctx: Ctx) {
  const { slug: raw } = await ctx.params;
  const slug = decodeURIComponent(raw);
  const pool = getPool();
  const team = await getTeamBySlug(pool, slug);
  if (!team) {
    return NextResponse.json({ error: "Server topilmadi" }, { status: 404 });
  }
  const denied = await requireTeamOwner(request, team);
  if (denied) {
    return denied;
  }
  try {
    const body = patchSchema.parse(await request.json());
    const client = await pool.connect();
    try {
      if (body.displayName !== undefined) {
        await updateTeamDisplayName(client, { teamId: team.id, displayName: body.displayName });
      }
      if (body.isPublished !== undefined) {
        await setTeamPublished(client, { teamId: team.id, published: body.isPublished });
      }
      await insertAuditEvent(client, {
        kind: "web.server.update",
        actor: "web",
        payload: {
          teamId: team.id,
          serverSlug: team.slug,
          displayName: body.displayName,
          isPublished: body.isPublished,
        },
      });
    } finally {
      client.release();
    }
    const fresh = await getTeamBySlug(pool, slug);
    return NextResponse.json({
      ok: true,
      server: fresh
        ? {
            id: fresh.id,
            slug: fresh.slug,
            displayName: fresh.display_name,
            isPublished: fresh.is_published,
          }
        : null,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(request: Request, ctx: Ctx) {
  const { slug: raw } = await ctx.params;
  const slug = decodeURIComponent(raw);
  const pool = getPool();
  const team = await getTeamBySlug(pool, slug);
  if (!team) {
    return NextResponse.json({ error: "Server topilmadi" }, { status: 404 });
  }
  const denied = await requireTeamOwner(request, team);
  if (denied) {
    return denied;
  }
  if (team.slug === DEFAULT_TEAM_SLUG) {
    return NextResponse.json(
      { error: "Standart serverni o‘chirib bo‘lmaydi", code: "DEFAULT_SERVER" },
      { status: 400 }
    );
  }
  const client = await pool.connect();
  try {
    await insertAuditEvent(client, {
      kind: "web.server.delete",
      actor: "web",
      payload: { teamId: team.id, serverSlug: team.slug, displayName: team.display_name },
    });
    await deleteTeamCascade(client, team.id);
  } finally {
    client.release();
  }
  return NextResponse.json({ ok: true });
}
