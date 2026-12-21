-- Wolves vs Eagles: Wildlands AR
-- Migration 001: Foundation, Private Rooms, Arena Cover Geometry, Matches & Leaderboards
-- Privacy invariant: zero raw camera frames, zero facial photos, zero biometric templates.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS profiles (
  account_id UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  display_name VARCHAR(24) NOT NULL,
  avatar_id VARCHAR(32) NOT NULL, -- Non-photo vector avatar ID only
  preferred_team VARCHAR(12) NOT NULL DEFAULT 'any'
    CHECK (preferred_team IN ('wolves', 'eagles', 'any')),
  safety_version VARCHAR(32) NOT NULL,
  safety_accepted_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS player_settings (
  account_id UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  settings_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(20) NOT NULL UNIQUE,
  room_name VARCHAR(40) NOT NULL,
  host_account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  mode VARCHAR(32) NOT NULL
    CHECK (mode IN ('duel_1v1', 'squad_clash', 'cover_control', 'intel_run', 'custom_nvn')),
  team_size SMALLINT NOT NULL CHECK (team_size BETWEEN 1 AND 6),
  teams_locked BOOLEAN NOT NULL DEFAULT FALSE,
  allow_late_spectator BOOLEAN NOT NULL DEFAULT FALSE,
  match_duration_sec INTEGER NOT NULL CHECK (match_duration_sec BETWEEN 120 AND 1200),
  score_limit INTEGER NOT NULL CHECK (score_limit BETWEEN 1 AND 200),
  loot_density VARCHAR(16) NOT NULL CHECK (loot_density IN ('low', 'standard', 'high')),
  mission_type VARCHAR(32) NOT NULL
    CHECK (mission_type IN ('eliminations', 'uplink_capture', 'intel_run', 'supply_control', 'reboot_ally', 'sudden_death')),
  cover_mode VARCHAR(32) NOT NULL DEFAULT 'manual_anchors'
    CHECK (cover_mode IN ('manual_anchors', 'enhanced_ar_assisted')),
  arena_safe_radius_meters REAL NOT NULL CHECK (arena_safe_radius_meters BETWEEN 6 AND 60),
  passcode_hash TEXT,
  passcode_salt TEXT,
  state VARCHAR(24) NOT NULL DEFAULT 'lobby'
    CHECK (state IN ('lobby', 'safety_check', 'arena_setup', 'calibration', 'countdown', 'active', 'paused', 'results', 'closed')),
  loot_seed VARCHAR(64) NOT NULL,
  players_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  host_confirmed_safe_venue BOOLEAN NOT NULL DEFAULT TRUE CHECK (host_confirmed_safe_venue = TRUE),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_rooms_host ON rooms(host_account_id);
CREATE INDEX IF NOT EXISTS idx_rooms_state ON rooms(state);

CREATE TABLE IF NOT EXISTS room_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  issued_by_account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  token VARCHAR(64) NOT NULL UNIQUE,
  token_signature TEXT NOT NULL,
  nonce VARCHAR(64) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_room_invites_room ON room_invites(room_id);
CREATE INDEX IF NOT EXISTS idx_room_invites_token ON room_invites(token);
CREATE INDEX IF NOT EXISTS idx_room_invites_expiry ON room_invites(expires_at);

CREATE TABLE IF NOT EXISTS arenas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL UNIQUE REFERENCES rooms(id) ON DELETE CASCADE,
  calibration_marker_id VARCHAR(64) NOT NULL,
  boundary_polygon JSONB NOT NULL,
  spawn_points JSONB NOT NULL DEFAULT '[]'::jsonb,
  loot_zones JSONB NOT NULL DEFAULT '[]'::jsonb,
  objective_zones JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cover_volumes (
  id VARCHAR(64) NOT NULL,
  arena_id UUID NOT NULL REFERENCES arenas(id) ON DELETE CASCADE,
  cover_type VARCHAR(16) NOT NULL CHECK (cover_type IN ('box', 'cylinder', 'barrier')),
  label VARCHAR(48),
  pos_x REAL NOT NULL,
  pos_y REAL NOT NULL,
  pos_z REAL NOT NULL,
  rot_x REAL NOT NULL DEFAULT 0,
  rot_y REAL NOT NULL DEFAULT 0,
  rot_z REAL NOT NULL DEFAULT 0,
  dim_w REAL NOT NULL CHECK (dim_w > 0 AND dim_w <= 30),
  dim_h REAL NOT NULL CHECK (dim_h > 0 AND dim_h <= 10),
  dim_d REAL NOT NULL CHECK (dim_d > 0 AND dim_d <= 30),
  source VARCHAR(32) NOT NULL DEFAULT 'manual_host'
    CHECK (source IN ('manual_host', 'ar_suggested_confirmed')),
  safety_approved BOOLEAN NOT NULL DEFAULT TRUE CHECK (safety_approved = TRUE),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (arena_id, id)
);

CREATE TABLE IF NOT EXISTS matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  mode VARCHAR(32) NOT NULL,
  mission_type VARCHAR(32) NOT NULL,
  winning_team VARCHAR(12) NOT NULL CHECK (winning_team IN ('wolves', 'eagles', 'draw')),
  wolves_score INTEGER NOT NULL DEFAULT 0,
  eagles_score INTEGER NOT NULL DEFAULT 0,
  end_reason VARCHAR(24) NOT NULL
    CHECK (end_reason IN ('score_limit', 'timer_expired', 'host_ended', 'forfeit')),
  started_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_matches_ended_at ON matches(ended_at DESC);

CREATE TABLE IF NOT EXISTS match_player_stats (
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  team VARCHAR(12) NOT NULL CHECK (team IN ('wolves', 'eagles')),
  eliminations INTEGER NOT NULL DEFAULT 0,
  assists INTEGER NOT NULL DEFAULT 0,
  deaths INTEGER NOT NULL DEFAULT 0,
  healing_done INTEGER NOT NULL DEFAULT 0,
  objective_score INTEGER NOT NULL DEFAULT 0,
  damage_dealt INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (match_id, account_id)
);

CREATE INDEX IF NOT EXISTS idx_match_stats_account ON match_player_stats(account_id);

CREATE TABLE IF NOT EXISTS leaderboard_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(40) NOT NULL,
  owner_account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  invite_code VARCHAR(16) NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS leaderboard_group_members (
  group_id UUID NOT NULL REFERENCES leaderboard_groups(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (group_id, account_id)
);

CREATE TABLE IF NOT EXISTS safety_events_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  triggered_by_account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  event_type VARCHAR(32) NOT NULL
    CHECK (event_type IN ('safety_pause', 'boundary_exit', 'bystander_entered', 'host_pause', 'camera_stopped')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
