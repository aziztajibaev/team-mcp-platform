-- Faqat web_markdown manbalar; eski turlar va ularning chunk lari olib tashlanadi
PRAGMA foreign_keys = OFF;
BEGIN IMMEDIATE TRANSACTION;

CREATE TABLE IF NOT EXISTS teams (
  id TEXT PRIMARY KEY NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO teams (id, slug, display_name)
VALUES ('00000000-0000-4000-8000-000000000001', 'default', 'Standart jamoa');

DELETE FROM doc_chunks WHERE source_id IN (SELECT id FROM sources WHERE type != 'web_markdown');
DELETE FROM sync_runs WHERE source_id IN (SELECT id FROM sources WHERE type != 'web_markdown');
DELETE FROM sources WHERE type != 'web_markdown';

CREATE TABLE sources__web_only (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type = 'web_markdown'),
  config TEXT NOT NULL DEFAULT '{}',
  tags TEXT NOT NULL DEFAULT '[]',
  team_id TEXT NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001' REFERENCES teams(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT INTO sources__web_only (id, name, type, config, tags, created_at, updated_at)
SELECT id, name, type, config, tags, created_at, updated_at FROM sources;

DROP TABLE sources;
ALTER TABLE sources__web_only RENAME TO sources;

CREATE INDEX IF NOT EXISTS sources_team_idx ON sources (team_id);

COMMIT;
PRAGMA foreign_keys = ON;
