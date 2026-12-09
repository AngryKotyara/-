PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS metadata (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS patents (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  country TEXT NOT NULL,
  type TEXT NOT NULL,
  date TEXT NOT NULL,
  family TEXT UNIQUE,
  search_text TEXT NOT NULL,
  document TEXT NOT NULL CHECK (json_valid(document))
);
CREATE INDEX IF NOT EXISTS patents_category ON patents(category);
CREATE INDEX IF NOT EXISTS patents_country ON patents(country);
CREATE INDEX IF NOT EXISTS patents_date ON patents(date DESC, id);
PRAGMA user_version = 1;
