import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { applyMigrationSql, closePool, getPool } from "./pool.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

async function sourcesTableSql(): Promise<string | undefined> {
  const pool = getPool();
  const { rows } = await pool.query<{ sql: string }>(
    `SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'sources'`
  );
  return rows[0]?.sql;
}

async function sourcesHasColumn(name: string): Promise<boolean> {
  const pool = getPool();
  const { rows } = await pool.query<{ name: string }>("PRAGMA table_info(sources)");
  return rows.some(r => r.name === name);
}

async function teamsHasColumn(name: string): Promise<boolean> {
  const pool = getPool();
  const { rows } = await pool.query<{ name: string }>("PRAGMA table_info(teams)");
  return rows.some(r => r.name === name);
}

async function main(): Promise<void> {
  const sqlDir = join(__dirname, "..", "sql");
  const initPath = join(sqlDir, "001_init.sql");
  await applyMigrationSql(await readFile(initPath, "utf8"));
  // eslint-disable-next-line no-console
  console.log("Migrations applied: 001_init.sql");

  let ddl = await sourcesTableSql();
  if (ddl && !ddl.includes("web_markdown")) {
    await applyMigrationSql(
      await readFile(join(sqlDir, "002_recreate_sources_web_markdown.sql"), "utf8")
    );
    // eslint-disable-next-line no-console
    console.log("Migrations applied: 002_recreate_sources_web_markdown.sql");
    ddl = await sourcesTableSql();
  }

  if (ddl && (ddl.includes("local_folder") || ddl.includes("github_repo"))) {
    await applyMigrationSql(
      await readFile(join(sqlDir, "003_sources_web_markdown_only.sql"), "utf8")
    );
    // eslint-disable-next-line no-console
    console.log("Migrations applied: 003_sources_web_markdown_only.sql");
  }

  await applyMigrationSql(
    await readFile(join(sqlDir, "004_teams_bootstrap.sql"), "utf8")
  );
  // eslint-disable-next-line no-console
  console.log("Migrations applied: 004_teams_bootstrap.sql");

  await applyMigrationSql(
    await readFile(join(sqlDir, "005_users_sessions_team_acl.sql"), "utf8")
  );
  // eslint-disable-next-line no-console
  console.log("Migrations applied: 005_users_sessions_team_acl.sql");

  if (!(await teamsHasColumn("owner_user_id"))) {
    await applyMigrationSql(
      `ALTER TABLE teams ADD COLUMN owner_user_id TEXT REFERENCES users(id);`
    );
    // eslint-disable-next-line no-console
    console.log("Migrations applied: teams.owner_user_id (ALTER)");
  }

  if (!(await teamsHasColumn("is_published"))) {
    await applyMigrationSql(
      `ALTER TABLE teams ADD COLUMN is_published INTEGER NOT NULL DEFAULT 1;`
    );
    // eslint-disable-next-line no-console
    console.log("Migrations applied: teams.is_published (ALTER)");
  }

  if (!(await sourcesHasColumn("team_id"))) {
    await applyMigrationSql(
      `ALTER TABLE sources ADD COLUMN team_id TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';`
    );
    // eslint-disable-next-line no-console
    console.log("Migrations applied: sources.team_id (ALTER)");
  }

  if (await sourcesHasColumn("team_id")) {
    await applyMigrationSql(
      `CREATE INDEX IF NOT EXISTS sources_team_idx ON sources (team_id);`
    );
  }

  await applyMigrationSql(
    await readFile(join(sqlDir, "006_user_api_tokens.sql"), "utf8")
  );
  // eslint-disable-next-line no-console
  console.log("Migrations applied: 006_user_api_tokens.sql");

  await closePool();
}

main().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
