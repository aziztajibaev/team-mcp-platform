import { NextResponse } from "next/server";
import {
  getDocChunkByPath,
  getPool,
  getTeamBySlug,
  listSources,
  listWebDocsForSource,
} from "@team-mcp/db";
import { requireTeamRead } from "@/lib/admin-auth";
import { createZip, slugFileSegment, type ZipFileEntry } from "@/lib/zip";

type Ctx = { params: Promise<{ slug: string }> };

export async function GET(request: Request, ctx: Ctx) {
  const { slug: raw } = await ctx.params;
  const slug = decodeURIComponent(raw);
  const pool = getPool();
  const team = await getTeamBySlug(pool, slug);
  if (!team) {
    return NextResponse.json({ error: "Server topilmadi" }, { status: 404 });
  }
  const denied = await requireTeamRead(request, team);
  if (denied) {
    return denied;
  }

  const entries: ZipFileEntry[] = [];
  const sources = await listSources(pool, team.id);
  for (const source of sources) {
    const sourceDir = slugFileSegment(source.name);
    const docs = await listWebDocsForSource(pool, source.id, team.id);
    for (const doc of docs) {
      const full = await getDocChunkByPath(pool, source.id, doc.path, team.id);
      if (!full) {
        continue;
      }
      entries.push({
        path: `${team.slug}/${sourceDir}/${full.path}`,
        content: full.content,
      });
    }
  }

  const manifest = {
    exportedAt: new Date().toISOString(),
    server: {
      id: team.id,
      slug: team.slug,
      displayName: team.display_name,
      isPublished: team.is_published,
    },
    sources: sources.map(source => ({
      id: source.id,
      name: source.name,
      type: source.type,
      tags: source.tags,
    })),
    fileCount: entries.length,
  };
  entries.unshift({
    path: `${team.slug}/manifest.json`,
    content: JSON.stringify(manifest, null, 2),
  });
  if (entries.length === 1) {
    entries.push({
      path: `${team.slug}/README.md`,
      content: `# ${team.display_name}\n\nBu serverda eksport qilinadigan Markdown fayl topilmadi.\n`,
    });
  }

  const zip = createZip(entries);
  const filename = `${slugFileSegment(team.slug)}-server-export.zip`;
  const body = new Uint8Array(zip);
  return new Response(body, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
