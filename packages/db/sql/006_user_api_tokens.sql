-- AI / avtomatlashtirish uchun foydalanuvchi API tokenlari (Bearer mcp_...)
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS user_api_tokens (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  token_prefix TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS user_api_tokens_hash_idx ON user_api_tokens (token_hash);
CREATE INDEX IF NOT EXISTS user_api_tokens_user_idx ON user_api_tokens (user_id);
