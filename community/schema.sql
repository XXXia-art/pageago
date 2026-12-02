CREATE TABLE IF NOT EXISTS theme_submissions (
  id TEXT PRIMARY KEY,
  content_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved')),
  name TEXT NOT NULL,
  author TEXT NOT NULL,
  version TEXT NOT NULL,
  paper TEXT NOT NULL,
  ink TEXT NOT NULL,
  accent TEXT NOT NULL,
  package_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  published_at INTEGER
);

CREATE INDEX IF NOT EXISTS theme_catalog_order
  ON theme_submissions(status, published_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS theme_legacy_catalog_order
  ON theme_submissions(published_at DESC, id DESC)
  WHERE status = 'approved' AND json_extract(package_json, '$.schemaVersion') = 1;
