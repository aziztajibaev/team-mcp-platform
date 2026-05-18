import { NextResponse } from "next/server";
import { z } from "zod";
import {
  addTeamMember,
  getPool,
  getTeamBySlug,
  getUserByUsername,
  getUserPublicById,
  insertAuditEvent,
  listTeamMembers,
  removeTeamMember,
} from "@team-mcp/db";
import {
  legacyApiKeyMatches,
  requireTeamEdit,
  requireTeamOwner,
  resolveSessionUserId,
} from "@/lib/admin-auth";

const postSchema = z.object({ username: z.string().min(1).max(64).trim() });
const deleteSchema = z.object({ username: z.string().min(1).max(64).trim() });

type Ctx = { params: Promise<{ slug: string }> };

export async function GET(request: Request, ctx: Ctx) {
  const { slug: raw } = await ctx.params;
  const slug = decodeURIComponent(raw);
  const pool = getPool();
  const team = await getTeamBySlug(pool, slug);
  if (!team) {
    return NextResponse.json({ error: "Server topilmadi" }, { status: 404 });
  }
  const denied = await requireTeamEdit(request, team);
  if (denied) {
    return denied;
  }
  const owner =
    team.owner_user_id === null
      ? null
      : await getUserPublicById(pool, team.owner_user_id);
  const editors = await listTeamMembers(pool, team.id);
  return NextResponse.json({ owner, editors });
}

export async function POST(request: Request, ctx: Ctx) {
  const { slug: raw } = await ctx.params;
  const slug = decodeURIComponent(raw);
  const pool = getPool();
  const team = await getTeamBySlug(pool, slug);
  if (!team) {
    return NextResponse.json({ error: "Server topilmadi" }, { status: 404 });
  }
  const denied = await requireTeamEdit(request, team);
  if (denied) {
    return denied;
  }
  try {
    const body = postSchema.parse(await request.json());
    const target = await getUserByUsername(pool, body.username);
    if (!target) {
      return NextResponse.json({ error: "Foydalanuvchi topilmadi" }, { status: 404 });
    }
    if (team.owner_user_id === target.id) {
      return NextResponse.json({ error: "Egasi allaqachon to‘liq ruxsatga ega" }, { status: 400 });
    }
    const client = await pool.connect();
    try {
      await addTeamMember(client, { teamId: team.id, userId: target.id });
      await insertAuditEvent(client, {
        kind: "web.member.add",
        actor: "web",
        payload: {
          teamId: team.id,
          serverSlug: team.slug,
          userId: target.id,
          username: target.username,
        },
      });
    } finally {
      client.release();
    }
    return NextResponse.json({ ok: true });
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
  try {
    const body = deleteSchema.parse(await request.json());
    const target = await getUserByUsername(pool, body.username);
    if (!target) {
      return NextResponse.json({ error: "Foydalanuvchi topilmadi" }, { status: 404 });
    }
    const sessionUser = await resolveSessionUserId(request);
    const isSelf = sessionUser === target.id;
    if (!isSelf && !legacyApiKeyMatches(request)) {
      const denied = await requireTeamOwner(request, team);
      if (denied) {
        return denied;
      }
    }
    if (team.owner_user_id === target.id) {
      return NextResponse.json({ error: "Egasini hammualliflar ro‘yxatidan olib tashlab bo‘lmaydi" }, {
        status: 400,
      });
    }
    const client = await pool.connect();
    try {
      await removeTeamMember(client, { teamId: team.id, userId: target.id });
      await insertAuditEvent(client, {
        kind: "web.member.remove",
        actor: "web",
        payload: {
          teamId: team.id,
          serverSlug: team.slug,
          userId: target.id,
          username: target.username,
        },
      });
    } finally {
      client.release();
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
