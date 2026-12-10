-- One row per player (per device): the best career they have had. The id is a hash of a random key that
-- only their device knows, so nobody else can change their row.
CREATE TABLE IF NOT EXISTS coaches (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  pts INTEGER NOT NULL,
  tier TEXT NOT NULL,
  titles INTEGER NOT NULL,
  w INTEGER NOT NULL,
  l INTEGER NOT NULL,
  seasons INTEGER NOT NULL,
  clubs TEXT NOT NULL,
  active INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  look TEXT,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS coaches_pts ON coaches (pts DESC, updated ASC);
