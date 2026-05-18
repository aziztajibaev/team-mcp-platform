import { NextResponse } from "next/server";
import {
  getDocChunkByPath,
  getPool,
  getSourceById,
  getTeamById,
  listWebDocsForSource,
} from "@team-mcp/db";
import { requireTeamRead } from "@/lib/admin-auth";
import { createZip, slugFileSegment, type ZipFileEntry } from "@/lib/zip";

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

  const sourceDir = slugFileSegment(source.name);
  const docs = await listWebDocsForSource(pool, source.id, team.id);
  const entries: ZipFileEntry[] = [
    {
      path: `${team.slug}/${sourceDir}/manifest.json`,
      content: JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          server: {
            id: team.id,
            slug: team.slug,
            displayName: team.display_name,
          },
          source: {
            id: source.id,
            name: source.name,
            type: source.type,
            tags: source.tags,
          },
          fileCount: docs.length,
        },
        null,
        2
      ),
    },
  ];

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
  if (entries.length === 1) {
    entries.push({
      path: `${team.slug}/${sourceDir}/README.md`,
      content: `# ${source.name}\n\nBu manbada eksport qilinadigan Markdown fayl topilmadi.\n`,
    });
  }

  const zip = createZip(entries);
  const filename = `${slugFileSegment(team.slug)}-${slugFileSegment(source.name)}.zip`;
  const body = new Uint8Array(zip);
  return new Response(body, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
