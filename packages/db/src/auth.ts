import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import type { SqlClient, SqlPool } from "./pool.js";
import { getPool } from "./pool.js";
import type { TeamRow } from "./queries.js";

const SCRYPT_OPTS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 } as const;

export function hashPassword(plain: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(plain, salt, 64, SCRYPT_OPTS);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verifyPassword(plain: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, saltB64, hashB64] = parts;
  if (!saltB64 || !hashB64) {
    return false;
  }
  let salt: Buffer;
  let expected: Buffer;
  try {
    salt = Buffer.from(saltB64, "base64");
    expected = Buffer.from(hashB64, "base64");
  } catch {
    return false;
  }
  const actual = scryptSync(plain, salt, expected.length, SCRYPT_OPTS);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function sha256Hex(s: string): string {
  return createHash("sha256").update(s, "utf8").digest("hex");
}

export type UserPublic = { id: string; username: string };

export async function countUsers(pool: SqlPool = getPool()): Promise<number> {
  const { rows } = await pool.query<{ n: number }>(`SELECT COUNT(*) AS n FROM users`);
  return Number(rows[0]?.n ?? 0);
}

export async function insertUser(
  client: SqlClient,
  input: { username: string; passwordHash: string }
): Promise<string> {
  const id = randomUUID();
  await client.query(`INSERT INTO users (id, username, password_hash) VALUES (?, ?, ?)`, [
    id,
    input.username.trim(),
    input.passwordHash,
  ]);
  return id;
}

export async function getUserByUsername(
  pool: SqlPool,
  username: string
): Promise<{ id: string; username: string; password_hash: string } | null> {
  const { rows } = await pool.query<{
    id: string;
    username: string;
    password_hash: string;
  }>(`SELECT id, username, password_hash FROM users WHERE username = ? COLLATE NOCASE`, [
    username.trim(),
  ]);
  const r = rows[0];
  return r ?? null;
}

export async function getUserPublicById(
  pool: SqlPool,
  id: string
): Promise<UserPublic | null> {
  const { rows } = await pool.query<{ id: string; username: string }>(
    `SELECT id, username FROM users WHERE id = ?`,
    [id]
  );
  const r = rows[0];
  return r ?? null;
}

export async function updateUserUsername(
  client: SqlClient,
  input: { userId: string; username: string }
): Promise<void> {
  await client.query(`UPDATE users SET username = ? WHERE id = ?`, [
    input.username.trim(),
    input.userId,
  ]);
}

export async function updateUserPasswordHash(
  client: SqlClient,
  input: { userId: string; passwordHash: string }
): Promise<void> {
  await client.query(`UPDATE users SET password_hash = ? WHERE id = ?`, [
    input.passwordHash,
    input.userId,
  ]);
}

export async function createSessionToken(
  client: SqlClient,
  input: { userId: string; ttlDays?: number }
): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = sha256Hex(token);
  const id = randomUUID();
  const days = input.ttlDays ?? 30;
  const expiresAt = new Date(Date.now() + days * 86400000).toISOString();
  await client.query(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`,
    [id, input.userId, tokenHash, expiresAt]
  );
  return token;
}

export async function findUserIdBySessionToken(
  pool: SqlPool,
  token: string | undefined | null
): Promise<string | null> {
  if (!token?.trim()) {
    return null;
  }
  const tokenHash = sha256Hex(token.trim());
  const { rows } = await pool.query<{ user_id: string }>(
    `SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > datetime('now')`,
    [tokenHash]
  );
  return rows[0]?.user_id ?? null;
}

export async function revokeSessionByToken(pool: SqlPool, token: string): Promise<void> {
  const tokenHash = sha256Hex(token.trim());
  await pool.query(`DELETE FROM sessions WHERE token_hash = ?`, [tokenHash]);
}

export async function claimDefaultTeamIfUnowned(
  client: SqlClient,
  userId: string
): Promise<void> {
  await client.query(
    `UPDATE teams SET owner_user_id = ? WHERE slug = 'default' AND owner_user_id IS NULL`,
    [userId]
  );
}

export function userIsTeamOwner(team: TeamRow, userId: string | null): boolean {
  return Boolean(userId && team.owner_user_id === userId);
}

export async function userCanEditTeam(
  pool: SqlPool,
  team: TeamRow,
  userId: string | null
): Promise<boolean> {
  if (!userId) {
    return false;
  }
  if (team.owner_user_id === userId) {
    return true;
  }
  if (team.owner_user_id === null) {
    return false;
  }
  const { rows } = await pool.query<{ one: number }>(
    `SELECT 1 AS one FROM team_members WHERE team_id = ? AND user_id = ?`,
    [team.id, userId]
  );
  return rows.length > 0;
}

/** Nashr qilinmagan serverni o‘qish/yozish: egalar va hammualliflar */
export async function userCanAccessPrivateTeam(
  pool: SqlPool,
  team: TeamRow,
  userId: string | null
): Promise<boolean> {
  return userCanEditTeam(pool, team, userId);
}

export async function addTeamMember(
  client: SqlClient,
  input: { teamId: string; userId: string }
): Promise<void> {
  await client.query(
    `INSERT OR IGNORE INTO team_members (team_id, user_id, role) VALUES (?, ?, 'editor')`,
    [input.teamId, input.userId]
  );
}

export async function removeTeamMember(
  client: SqlClient,
  input: { teamId: string; userId: string }
): Promise<void> {
  await client.query(`DELETE FROM team_members WHERE team_id = ? AND user_id = ?`, [
    input.teamId,
    input.userId,
  ]);
}

export type TeamMemberRow = { user_id: string; username: string };

export async function listTeamMembers(
  pool: SqlPool,
  teamId: string
): Promise<TeamMemberRow[]> {
  const { rows } = await pool.query<{ user_id: string; username: string }>(
    `SELECT tm.user_id, u.username
     FROM team_members tm
     JOIN users u ON u.id = tm.user_id
     WHERE tm.team_id = ?
     ORDER BY LOWER(u.username)`,
    [teamId]
  );
  return rows;
}

export async function setTeamPublished(
  client: SqlClient,
  input: { teamId: string; published: boolean }
): Promise<void> {
  await client.query(`UPDATE teams SET is_published = ? WHERE id = ?`, [
    input.published ? 1 : 0,
    input.teamId,
  ]);
}

/** Brauzer sessiyasi yoki `mcp_...` API token */
export async function resolveUserIdFromAuthSecret(
  pool: SqlPool,
  secret: string,
  legacyKey?: string | null
): Promise<string | null> {
  const s = secret.trim();
  if (!s || s === legacyKey) {
    return null;
  }
  const fromSession = await findUserIdBySessionToken(pool, s);
  if (fromSession) {
    return fromSession;
  }
  return findUserIdByUserApiToken(pool, s);
}

export async function createUserApiToken(
  client: SqlClient,
  input: { userId: string; name: string }
): Promise<{ id: string; plaintext: string; prefix: string }> {
  const id = randomUUID();
  const tail = randomBytes(24).toString("hex");
  const plaintext = `mcp_${tail}`;
  const tokenHash = sha256Hex(plaintext);
  const prefix = `${plaintext.slice(0, 14)}…`;
  await client.query(
    `INSERT INTO user_api_tokens (id, user_id, name, token_hash, token_prefix) VALUES (?, ?, ?, ?, ?)`,
    [id, input.userId, input.name.trim().slice(0, 120), tokenHash, prefix]
  );
  return { id, plaintext, prefix };
}

export async function findUserIdByUserApiToken(
  pool: SqlPool,
  token: string | undefined | null
): Promise<string | null> {
  if (!token?.trim()) {
    return null;
  }
  const tokenHash = sha256Hex(token.trim());
  const { rows } = await pool.query<{ user_id: string }>(
    `SELECT user_id FROM user_api_tokens WHERE token_hash = ?`,
    [tokenHash]
  );
  return rows[0]?.user_id ?? null;
}

export type UserApiTokenListRow = {
  id: string;
  name: string;
  token_prefix: string;
  created_at: string;
};

export async function listUserApiTokens(
  pool: SqlPool,
  userId: string
): Promise<UserApiTokenListRow[]> {
  const { rows } = await pool.query<UserApiTokenListRow>(
    `SELECT id, name, token_prefix, created_at FROM user_api_tokens WHERE user_id = ? ORDER BY datetime(created_at) DESC`,
    [userId]
  );
  return rows;
}

export async function revokeUserApiToken(
  pool: SqlPool,
  input: { userId: string; tokenId: string }
): Promise<boolean> {
  const { rows } = await pool.query<{ one: number }>(
    `DELETE FROM user_api_tokens WHERE id = ? AND user_id = ? RETURNING 1 AS one`,
    [input.tokenId, input.userId]
  );
  return rows.length > 0;
}
