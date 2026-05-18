import { randomUUID } from "node:crypto";
import type { SqlClient, SqlPool } from "./pool.js";
import { getPool } from "./pool.js";

export type TeamRow = {
  id: string;
  slug: string;
  display_name: string;
  created_at: Date;
  /** Yangi serverlar uchun egasi; `null` — migratsiya oldingi qatorlar */
  owner_user_id: string | null;
  /** `true` bo‘lsa MCP va umumiy qidiruv hammaga ochiq */
  is_published: boolean;
};

export type SourceRow = {
  id: string;
  name: string;
  type: "web_markdown";
  team_id: string;
  config: Record<string, unknown>;
  tags: string[];
  created_at: Date;
  updated_at: Date;
};

export type DocChunkRow = {
  id: string;
  source_id: string;
  uri: string;
  path: string;
  title: string | null;
  content: string;
  tags: string[];
};

function mapSourceRow(r: Record<string, unknown>): SourceRow {
  return {
    id: r.id as string,
    name: r.name as string,
    type: r.type as SourceRow["type"],
    team_id: r.team_id as string,
    config: JSON.parse((r.config as string) || "{}") as Record<string, unknown>,
    tags: JSON.parse((r.tags as string) || "[]") as string[],
    created_at: new Date(r.created_at as string),
    updated_at: new Date(r.updated_at as string),
  };
}

function mapTeamRow(r: Record<string, unknown>): TeamRow {
  const pub = r.is_published;
  return {
    id: r.id as string,
    slug: r.slug as string,
    display_name: r.display_name as string,
    created_at: new Date(r.created_at as string),
    owner_user_id: (r.owner_user_id as string | null | undefined) ?? null,
    is_published:
      pub === null || pub === undefined ? true : Number(pub) === 1,
  };
}

export async function listTeams(pool: SqlPool = getPool()): Promise<TeamRow[]> {
  const { rows } = await pool.query<Record<string, unknown>>(
    `SELECT id, slug, display_name, owner_user_id, is_published, created_at
     FROM teams ORDER BY LOWER(display_name)`
  );
  return rows.map(mapTeamRow);
}

/** `mapTeamRow` bilan mos: NULL yoki 1 = hammaga ochiq; faqat 0 = yashirin */
const SQL_TEAM_IS_PUBLIC = `(is_published IS NULL OR is_published = 1)`;

/** Nashr qilingan (ochiq) serverlar — login shart emas */
export async function listPublishedTeams(pool: SqlPool = getPool()): Promise<TeamRow[]> {
  const { rows } = await pool.query<Record<string, unknown>>(
    `SELECT id, slug, display_name, owner_user_id, is_published, created_at
     FROM teams WHERE ${SQL_TEAM_IS_PUBLIC} ORDER BY LOWER(display_name)`
  );
  return rows.map(mapTeamRow);
}

/** Nashr qilinganlar + foydalanuvchining serverlari (egasi yoki hammuallif) */
export async function listTeamsVisibleToUser(
  pool: SqlPool,
  userId: string | null
): Promise<TeamRow[]> {
  if (!userId) {
    return listPublishedTeams(pool);
  }
  const { rows } = await pool.query<Record<string, unknown>>(
    `SELECT id, slug, display_name, owner_user_id, is_published, created_at
     FROM teams
     WHERE ${SQL_TEAM_IS_PUBLIC}
        OR owner_user_id = ?
        OR id IN (SELECT team_id FROM team_members WHERE user_id = ?)
     ORDER BY LOWER(display_name)`,
    [userId, userId]
  );
  return rows.map(mapTeamRow);
}

export async function getTeamBySlug(pool: SqlPool, slug: string): Promise<TeamRow | null> {
  const { rows } = await pool.query<Record<string, unknown>>(
    `SELECT id, slug, display_name, owner_user_id, is_published, created_at
     FROM teams WHERE slug = ?`,
    [slug]
  );
  const r = rows[0];
  return r ? mapTeamRow(r) : null;
}

export async function getTeamById(pool: SqlPool, id: string): Promise<TeamRow | null> {
  const { rows } = await pool.query<Record<string, unknown>>(
    `SELECT id, slug, display_name, owner_user_id, is_published, created_at
     FROM teams WHERE id = ?`,
    [id]
  );
  const r = rows[0];
  return r ? mapTeamRow(r) : null;
}

export async function insertTeam(
  client: SqlClient,
  input: {
    slug: string;
    displayName: string;
    /** `null` — faqat eski API kaliti orqali yaratish */
    ownerUserId: string | null;
    /** Belgilanmasa: egasi bo‘lsa 0 (xususiy), aks holda 1 */
    isPublished?: boolean;
  }
): Promise<string> {
  const id = randomUUID();
  const published =
    input.isPublished !== undefined
      ? input.isPublished
      : input.ownerUserId
        ? false
        : true;
  await client.query(
    `INSERT INTO teams (id, slug, display_name, owner_user_id, is_published)
     VALUES (?, ?, ?, ?, ?)`,
    [id, input.slug, input.displayName, input.ownerUserId, published ? 1 : 0]
  );
  return id;
}

export async function updateTeamDisplayName(
  client: SqlClient,
  input: { teamId: string; displayName: string }
): Promise<void> {
  await client.query(`UPDATE teams SET display_name = ? WHERE id = ?`, [
    input.displayName.trim(),
    input.teamId,
  ]);
}

/** Manbalar va bog‘liq chunklar (CASCADE) bilan */
export async function deleteTeamCascade(client: SqlClient, teamId: string): Promise<void> {
  await client.query(`DELETE FROM team_members WHERE team_id = ?`, [teamId]);
  await client.query(`DELETE FROM sources WHERE team_id = ?`, [teamId]);
  await client.query(`DELETE FROM teams WHERE id = ?`, [teamId]);
}

function mapChunkRow(r: Record<string, unknown>): DocChunkRow {
  return {
    id: r.id as string,
    source_id: r.source_id as string,
    uri: r.uri as string,
    path: r.path as string,
    title: (r.title as string) ?? null,
    content: r.content as string,
    tags: JSON.parse((r.tags as string) || "[]") as string[],
  };
}

function fts5MatchPattern(q: string): string | null {
  const tokens = q.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return null;
  }
  return tokens.map(t => `"${t.replace(/"/g, '""')}"`).join(" AND ");
}

export async function listSources(pool: SqlPool, teamId: string): Promise<SourceRow[]> {
  const { rows } = await pool.query<Record<string, unknown>>(
    `SELECT id, name, type, team_id, config, tags, created_at, updated_at
     FROM sources WHERE team_id = ? ORDER BY name`,
    [teamId]
  );
  return rows.map(mapSourceRow);
}

export async function getSourceById(pool: SqlPool, id: string): Promise<SourceRow | null> {
  const { rows } = await pool.query<Record<string, unknown>>(
    `SELECT id, name, type, team_id, config, tags, created_at, updated_at FROM sources WHERE id = ?`,
    [id]
  );
  const r = rows[0];
  return r ? mapSourceRow(r) : null;
}

export async function insertSource(
  client: SqlClient,
  input: {
    name: string;
    type: "web_markdown";
    teamId: string;
    config: Record<string, unknown>;
    tags: string[];
  }
): Promise<string> {
  const id = randomUUID();
  await client.query(
    `INSERT INTO sources (id, name, type, team_id, config, tags, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
    [
      id,
      input.name,
      input.type,
      input.teamId,
      JSON.stringify(input.config),
      JSON.stringify(input.tags),
    ]
  );
  return id;
}

export async function updateSource(
  client: SqlClient,
  input: {
    sourceId: string;
    name: string;
    tags: string[];
    config: Record<string, unknown>;
  }
): Promise<void> {
  await client.query(
    `UPDATE sources SET name = ?, tags = ?, config = ?, updated_at = datetime('now') WHERE id = ?`,
    [
      input.name,
      JSON.stringify(input.tags),
      JSON.stringify(input.config),
      input.sourceId,
    ]
  );
}

export async function deleteSourceById(client: SqlClient, sourceId: string): Promise<void> {
  await client.query(`DELETE FROM sources WHERE id = ?`, [sourceId]);
}

export async function upsertChunk(
  client: SqlClient,
  input: {
    sourceId: string;
    uri: string;
    path: string;
    title: string | null;
    content: string;
    tags: string[];
  }
): Promise<void> {
  await client.query(
    `INSERT INTO doc_chunks (id, source_id, uri, path, title, content, tags)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (source_id, path) DO UPDATE SET
       uri = excluded.uri,
       title = excluded.title,
       content = excluded.content,
       tags = excluded.tags,
       updated_at = datetime('now')`,
    [
      randomUUID(),
      input.sourceId,
      input.uri,
      input.path,
      input.title,
      input.content,
      JSON.stringify(input.tags),
    ]
  );
}

export async function deleteChunksForSource(client: SqlClient, sourceId: string): Promise<void> {
  await client.query(`DELETE FROM doc_chunks WHERE source_id = ?`, [sourceId]);
}

export type SearchHit = {
  id: string;
  source_id: string;
  uri: string;
  path: string;
  title: string | null;
  snippet: string;
  rank: number;
};

export async function searchChunks(
  pool: SqlPool,
  query: string,
  opts: { teamId: string; sourceId?: string; limit: number }
): Promise<SearchHit[]> {
  const limit = opts.limit;
  const sourceId = opts.sourceId;
  const teamId = opts.teamId;
  const match = fts5MatchPattern(query);
  if (!match) {
    return [];
  }
  if (sourceId) {
    const { rows } = await pool.query<SearchHit>(
      `SELECT d.id, d.source_id, d.uri, d.path, d.title,
              snippet(doc_chunks_fts, 1, '', '', ' … ', 24) AS snippet,
              bm25(doc_chunks_fts) AS rank
       FROM doc_chunks_fts
       JOIN doc_chunks d ON doc_chunks_fts.rowid = d.rowid
       JOIN sources s ON s.id = d.source_id
       WHERE doc_chunks_fts MATCH ? AND d.source_id = ? AND s.team_id = ?
       ORDER BY rank
       LIMIT ?`,
      [match, sourceId, teamId, limit]
    );
    return rows;
  }
  const { rows } = await pool.query<SearchHit>(
    `SELECT d.id, d.source_id, d.uri, d.path, d.title,
            snippet(doc_chunks_fts, 1, '', '', ' … ', 24) AS snippet,
            bm25(doc_chunks_fts) AS rank
 FROM doc_chunks_fts JOIN doc_chunks d ON doc_chunks_fts.rowid = d.rowid
     JOIN sources s ON s.id = d.source_id
     WHERE doc_chunks_fts MATCH ? AND s.team_id = ?
     ORDER BY rank
     LIMIT ?`,
    [match, teamId, limit]
  );
  return rows;
}

export async function getChunkByUri(
  pool: SqlPool,
  uri: string,
  teamId: string
): Promise<DocChunkRow | null> {
  const { rows } = await pool.query<Record<string, unknown>>(
    `SELECT d.id, d.source_id, d.uri, d.path, d.title, d.content, d.tags
     FROM doc_chunks d
     JOIN sources s ON s.id = d.source_id
     WHERE d.uri = ? AND s.team_id = ?`,
    [uri, teamId]
  );
  const r = rows[0];
  return r ? mapChunkRow(r) : null;
}

export async function getChunkById(
  pool: SqlPool,
  id: string,
  teamId: string
): Promise<DocChunkRow | null> {
  const { rows } = await pool.query<Record<string, unknown>>(
    `SELECT d.id, d.source_id, d.uri, d.path, d.title, d.content, d.tags
     FROM doc_chunks d
     JOIN sources s ON s.id = d.source_id
     WHERE d.id = ? AND s.team_id = ?`,
    [id, teamId]
  );
  const r = rows[0];
  return r ? mapChunkRow(r) : null;
}

export type WebDocListRow = {
  id: string;
  path: string;
  title: string | null;
  updated_at: Date;
};

export async function listWebDocsForSource(
  pool: SqlPool,
  sourceId: string,
  teamId: string
): Promise<WebDocListRow[]> {
  const { rows } = await pool.query<Record<string, unknown>>(
    `SELECT d.id, d.path, d.title, d.updated_at
     FROM doc_chunks d
     JOIN sources s ON s.id = d.source_id
     WHERE d.source_id = ? AND s.team_id = ?
     ORDER BY LOWER(d.path)`,
    [sourceId, teamId]
  );
  return rows.map(r => ({
    id: r.id as string,
    path: r.path as string,
    title: (r.title as string) ?? null,
    updated_at: new Date(r.updated_at as string),
  }));
}

export async function getDocChunkByPath(
  pool: SqlPool,
  sourceId: string,
  path: string,
  teamId: string
): Promise<DocChunkRow | null> {
  const { rows } = await pool.query<Record<string, unknown>>(
    `SELECT d.id, d.source_id, d.uri, d.path, d.title, d.content, d.tags
     FROM doc_chunks d
     JOIN sources s ON s.id = d.source_id
     WHERE d.source_id = ? AND d.path = ? AND s.team_id = ?`,
    [sourceId, path, teamId]
  );
  const r = rows[0];
  return r ? mapChunkRow(r) : null;
}

export async function deleteDocChunk(
  pool: SqlPool,
  sourceId: string,
  path: string,
  teamId: string
): Promise<void> {
  await pool.query(
    `DELETE FROM doc_chunks WHERE source_id = ? AND path = ?
     AND source_id IN (SELECT id FROM sources WHERE team_id = ?)`,
    [sourceId, path, teamId]
  );
}

export async function insertAuditEvent(
  pool: SqlPool | SqlClient,
  input: { kind: string; actor?: string; payload: Record<string, unknown> }
): Promise<void> {
  await pool.query(`INSERT INTO audit_events (kind, actor, payload) VALUES (?, ?, ?)`, [
    input.kind,
    input.actor ?? null,
    JSON.stringify(input.payload),
  ]);
}

export type AuditEventRow = {
  id: number;
  kind: string;
  actor: string | null;
  payload: Record<string, unknown>;
  created_at: Date;
};

export async function recentAuditEvents(
  pool: SqlPool,
  input: { limit: number; teamId?: string }
): Promise<AuditEventRow[]> {
  const scanLimit = input.teamId ? Math.max(input.limit * 8, 100) : input.limit;
  const { rows } = await pool.query<{
    id: number;
    kind: string;
    actor: string | null;
    payload: string;
    created_at: string;
  }>(
    `SELECT id, kind, actor, payload, created_at
     FROM audit_events ORDER BY id DESC LIMIT ?`,
    [scanLimit]
  );
  const mapped = rows
    .map(r => {
      let payload: Record<string, unknown> = {};
      try {
        payload = JSON.parse(r.payload || "{}") as Record<string, unknown>;
      } catch {
        payload = {};
      }
      return {
        id: r.id,
        kind: r.kind,
        actor: r.actor,
        payload,
        created_at: new Date(r.created_at),
      };
    })
    .filter(r => !input.teamId || r.payload.teamId === input.teamId);
  return mapped.slice(0, input.limit);
}

export async function insertSyncRunStarted(
  client: SqlPool | SqlClient,
  input: { sourceId: string; message?: string }
): Promise<number> {
  const { rows } = await client.query<{ id: number }>(
    `INSERT INTO sync_runs (source_id, status, message, stats)
     VALUES (?, 'started', ?, '{}')
     RETURNING id`,
    [input.sourceId, input.message ?? null]
  );
  return rows[0]!.id;
}

export async function finishSyncRun(
  client: SqlPool | SqlClient,
  input: {
    id: number;
    status: "success" | "failed";
    message?: string;
    stats?: Record<string, unknown>;
  }
): Promise<void> {
  await client.query(
    `UPDATE sync_runs SET status = ?, message = COALESCE(?, message),
     stats = COALESCE(?, stats), finished_at = datetime('now') WHERE id = ?`,
    [
      input.status,
      input.message ?? null,
      input.stats === undefined ? null : JSON.stringify(input.stats),
      input.id,
    ]
  );
}

export async function insertToolCallEvent(
  pool: SqlPool,
  input: {
    toolName: string;
    sessionHint?: string;
    ok: boolean;
    durationMs?: number;
    input?: unknown;
    error?: string;
  }
): Promise<void> {
  await pool.query(
    `INSERT INTO tool_call_events (tool_name, session_hint, ok, duration_ms, input, error)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      input.toolName,
      input.sessionHint ?? null,
      input.ok ? 1 : 0,
      input.durationMs ?? null,
      input.input === undefined ? null : JSON.stringify(input.input),
      input.error ?? null,
    ]
  );
}

export async function recentToolCalls(
  pool: SqlPool,
  limit: number
): Promise<
  Array<{
    id: number;
    tool_name: string;
    ok: boolean;
    duration_ms: number | null;
    created_at: Date;
    error: string | null;
  }>
> {
  const { rows } = await pool.query<{
    id: number;
    tool_name: string;
    ok: number;
    duration_ms: number | null;
    created_at: string;
    error: string | null;
  }>(
    `SELECT id, tool_name, ok, duration_ms, created_at, error
     FROM tool_call_events ORDER BY id DESC LIMIT ?`,
    [limit]
  );
  return rows.map(r => ({
    id: r.id,
    tool_name: r.tool_name,
    ok: Boolean(r.ok),
    duration_ms: r.duration_ms,
    created_at: new Date(r.created_at),
    error: r.error,
  }));
}

export async function recentSyncRuns(
  pool: SqlPool,
  limit: number
): Promise<
  Array<{
    id: number;
    source_id: string;
    status: string;
    message: string | null;
    started_at: Date;
    finished_at: Date | null;
  }>
> {
  const { rows } = await pool.query<{
    id: number;
    source_id: string;
    status: string;
    message: string | null;
    started_at: string;
    finished_at: string | null;
  }>(
    `SELECT id, source_id, status, message, started_at, finished_at
     FROM sync_runs ORDER BY id DESC LIMIT ?`,
    [limit]
  );
  return rows.map(r => ({
    id: r.id,
    source_id: r.source_id,
    status: r.status,
    message: r.message,
    started_at: new Date(r.started_at),
    finished_at: r.finished_at ? new Date(r.finished_at) : null,
  }));
}
