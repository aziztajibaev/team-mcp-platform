-- Eski bazalar: sources jadvalida web_markdown turini qo‘llab-quvvatlash (CHECK yangilanishi)
PRAGMA foreign_keys = OFF;
BEGIN IMMEDIATE TRANSACTION;

CREATE TABLE sources__web_md_upgrade (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('local_folder', 'github_repo', 'web_markdown')),
  config TEXT NOT NULL DEFAULT '{}',
  tags TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT INTO sources__web_md_upgrade SELECT * FROM sources;

DROP TABLE sources;
ALTER TABLE sources__web_md_upgrade RENAME TO sources;

COMMIT;
PRAGMA foreign_keys = ON;
