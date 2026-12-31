-- shipsite_events: first-party event storage for the site's Worker D1.
-- Additive schema only. No delete triggers. No automatic purge.
-- The 90-day cleanup is a separate operation requiring explicit owner consent.

CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT,
  path TEXT,
  props TEXT,
  occurred_at TEXT,
  sid TEXT
);

CREATE INDEX IF NOT EXISTS idx_shipsite_events_occurred_at
  ON shipsite_events(occurred_at);
