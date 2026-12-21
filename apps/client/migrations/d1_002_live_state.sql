-- ShootAR Strongly-Consistent Live Multiplayer State Table (Cloudflare D1)
-- Eliminates KV eventual-consistency stale reads during live 1v1 combat, joins, and HP/ammo sync.

CREATE TABLE IF NOT EXISTS live_state (
  state_key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  expires_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_live_state_expires ON live_state(expires_at_ms);
