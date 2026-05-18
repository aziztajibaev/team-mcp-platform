-- Jamoalar jadvali (bitta instansiyada bir nechta jamoa)
CREATE TABLE IF NOT EXISTS teams (
  id TEXT PRIMARY KEY NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO teams (id, slug, display_name)
VALUES ('00000000-0000-4000-8000-000000000001', 'default', 'Standart jamoa');
