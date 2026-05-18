import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Mutex } from "./mutex.js";
import { resolveDatabaseBaseDir } from "./repo-root.js";

/** Matches `node:sqlite` SQLInputValue (not exported as a type in all @types versions). */
type SqlParam = null | number | bigint | string | NodeJS.ArrayBufferView;

const globalMutex = new Mutex();

let db: DatabaseSync | null = null;

export function getResolvedDatabasePath(): string {
  return parseSqlitePath();
}

function parseSqlitePath(): string {
  const base = resolveDatabaseBaseDir();
  const u = process.env.DATABASE_URL?.trim();
  if (!u) {
    return resolve(base, "data", "teammcp.db");
  }
  if (u.startsWith("postgresql:") || u.startsWith("postgres:")) {
    throw new Error(
      "PostgreSQL is no longer supported. Set DATABASE_URL=file:./data/teammcp.db (or an absolute path to a .db file)."
    );
  }
  if (u.startsWith("file:")) {
    const rest = u.slice(5);
    const raw = rest.startsWith("//") ? rest.slice(2) : rest;
    if (/^[A-Za-z]:[\\/]/.test(raw) || raw.startsWith("/") || raw.startsWith("\\")) {
      return resolve(raw);
    }
    return resolve(base, raw);
  }
  if (/^[A-Za-z]:[\\/]/.test(u) || u.startsWith("/") || u.startsWith("\\")) {
    return resolve(u);
  }
  return resolve(base, u);
}

function getDb(): DatabaseSync {
  if (!db) {
    const path = parseSqlitePath();
    mkdirSync(dirname(path), { recursive: true });
    db = new DatabaseSync(path);
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA foreign_keys = ON;");
  }
  return db;
}

export type SqlClient = {
  query<T = unknown>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  release(): void;
};

export type SqlPool = {
  query<T = unknown>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  connect(): Promise<SqlClient>;
};

function runQuery<T>(database: DatabaseSync, sql: string, params: unknown[] = []): { rows: T[] } {
  const stmt = database.prepare(sql);
  const trimmed = sql.trimStart();
  /** PRAGMA table_info va boshqa o‘qish PRAGMA lari natija qaytaradi; run() bo‘sh qoldirardi */
  const isSelect =
    /^(SELECT|WITH)\b/i.test(trimmed) || /^PRAGMA\b/i.test(trimmed);
  const hasReturning = /\bRETURNING\b/i.test(sql);
  if (isSelect || hasReturning) {
    const bound = params as SqlParam[];
    const rows = (params.length ? stmt.all(...bound) : stmt.all()) as Record<string, unknown>[];
    return { rows: rows as T[] };
  }
  if (params.length) {
    stmt.run(...(params as SqlParam[]));
  } else {
    stmt.run();
  }
  return { rows: [] };
}

/** @deprecated Use SqlPool */
export type Pool = SqlPool;
/** @deprecated Use SqlClient */
export type PoolClient = SqlClient;

const pool: SqlPool = {
  async query<T>(sql: string, params: unknown[] = []): Promise<{ rows: T[] }> {
    const release = await globalMutex.acquire();
    try {
      return runQuery(getDb(), sql, params);
    } finally {
      release();
    }
  },
  async connect(): Promise<SqlClient> {
    const release = await globalMutex.acquire();
    const database = getDb();
    return {
      async query<T>(sql: string, params: unknown[] = []): Promise<{ rows: T[] }> {
        return runQuery(database, sql, params);
      },
      release: () => {
        release();
      },
    };
  },
};

export function getPool(): SqlPool {
  return pool;
}

export async function applyMigrationSql(sql: string): Promise<void> {
  const release = await globalMutex.acquire();
  try {
    getDb().exec(sql);
  } finally {
    release();
  }
}

export async function closePool(): Promise<void> {
  const release = await globalMutex.acquire();
  try {
    if (db) {
      try {
        db.close();
      } catch {
        /* already closed */
      }
      db = null;
    }
  } finally {
    release();
  }
}
