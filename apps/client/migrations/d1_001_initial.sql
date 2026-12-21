-- Wolves vs Eagles: Wildlands AR — Cloudflare D1 (SQLite) Schema
-- Privacy invariant: zero raw camera frames, zero user photos, zero biometric templates.

CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  avatar_id TEXT NOT NULL,
  preferred_team TEXT NOT NULL DEFAULT 'any',
  safety_version TEXT NOT NULL,
  safety_accepted_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS player_settings (
  player_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  settings_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY,
  visible_code TEXT NOT NULL UNIQUE,
  room_name TEXT NOT NULL,
  host_player_id TEXT NOT NULL,
  host_display_name TEXT NOT NULL,
  mode TEXT NOT NULL,
  team_size INTEGER NOT NULL,
  max_players INTEGER NOT NULL,
  teams_locked INTEGER NOT NULL DEFAULT 0,
  allow_late_spectator INTEGER NOT NULL DEFAULT 0,
  match_duration_sec INTEGER NOT NULL,
  score_limit INTEGER NOT NULL,
  loot_density TEXT NOT NULL,
  mission_type TEXT NOT NULL,
  cover_mode TEXT NOT NULL,
  arena_safe_radius_meters REAL NOT NULL,
  has_passcode INTEGER NOT NULL DEFAULT 0,
  passcode_hash TEXT,
  passcode_salt TEXT,
  state TEXT NOT NULL DEFAULT 'lobby',
  players_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS room_invites (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  token_signature TEXT NOT NULL,
  nonce TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_d1_room_invites_token ON room_invites(token);
CREATE INDEX IF NOT EXISTS idx_d1_room_invites_room ON room_invites(room_id);

CREATE TABLE IF NOT EXISTS leaderboard_scores (
  player_id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  avatar_id TEXT NOT NULL,
  favorite_team TEXT NOT NULL,
  wins INTEGER NOT NULL DEFAULT 0,
  eliminations INTEGER NOT NULL DEFAULT 0,
  assists INTEGER NOT NULL DEFAULT 0,
  objective_score INTEGER NOT NULL DEFAULT 0,
  rating INTEGER NOT NULL DEFAULT 1500,
  updated_at TEXT NOT NULL
);
