import {
  getPool,
  getSourceById,
  finishSyncRun,
  insertSyncRunStarted,
} from "@team-mcp/db";

/**
 * web_markdown uchun sync — fayl tizimidan o‘qilmaydi; holat va audit uchun chaqiriladi.
 */
export async function syncSourceById(sourceId: string): Promise<{
  ok: boolean;
  stats: Record<string, unknown>;
  error?: string;
}> {
  const pool = getPool();
  const source = await getSourceById(pool, sourceId);
  if (!source) {
    return { ok: false, stats: {}, error: "source not found" };
  }

  if (source.type !== "web_markdown") {
    return { ok: false, stats: {}, error: "unsupported source type" };
  }

  const runId = await insertSyncRunStarted(pool, { sourceId });
  const stats = {
    type: "web_markdown",
    message:
      "Web markdown: kontent web API orqali saqlanadi. Qidiruv (search_docs) chunk lardan foydalanadi.",
  };
  await finishSyncRun(pool, { id: runId, status: "success", stats });
  return { ok: true, stats };
}
