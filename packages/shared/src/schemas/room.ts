import { z } from 'zod';
import { MATCH_STATES, ROOM_LIFECYCLE_STATES } from '../constants.js';
import { AvatarIdSchema } from './auth.js';

export const INVALID_ROOM_LINK_MESSAGE =
  'This private room link is invalid, expired, full, or has been revoked.';

export const PlayableRoomModeSchema = z.enum([
  'duel_1v1',
  'free_for_all',
  'squad_clash',
  'cover_control',
  'intel_run',
  'custom_nvn',
]);

export const MissionTypeSchema = z.enum([
  'eliminations',
  'points_target',
  'headshot_bounty',
  'uplink_capture',
  'intel_run',
  'supply_control',
  'reboot_ally',
  'sudden_death',
]);

export const CoverModeSchema = z.enum(['manual_anchors', 'enhanced_ar_assisted']);

export const LootDensitySchema = z.enum(['low', 'standard', 'high']);

/** head_and_body = precise small-head headshots allowed (long distance); body_only = torso-only hits (small spaces) */
export const HitZoneModeSchema = z.enum(['head_and_body', 'body_only']);
export type HitZoneMode = z.infer<typeof HitZoneModeSchema>;

export const MatchStateSchema = z.enum(MATCH_STATES);

export const RoomLifecycleStateSchema = z.enum(ROOM_LIFECYCLE_STATES);

export const CreateRoomRequestSchema = z
  .object({
    roomName: z
      .string()
      .trim()
      .min(3, 'Room name must be at least 3 characters')
      .max(40, 'Room name must be 40 characters or fewer'),
    mode: PlayableRoomModeSchema.default('duel_1v1'),
    teamSize: z.number().int().min(1).max(8).default(1),
    mapId: z.string().trim().min(2).max(40).default('outpost_ridge'),
    autoBalance: z.boolean().default(false),
    matchDurationSec: z.number().int().min(120).max(1200).default(300),
    scoreLimit: z.number().int().min(1).max(5000).default(7),
    lootDensity: LootDensitySchema.default('standard'),
    missionType: MissionTypeSchema.default('eliminations'),
    hitZoneMode: HitZoneModeSchema.default('head_and_body'),
    coverMode: CoverModeSchema.default('manual_anchors'),
    arenaSafeRadiusMeters: z.number().min(6).max(60).default(22),
    allowLateSpectator: z.boolean().default(false),
    requirePasscode: z.boolean().default(false),
    passcode: z
      .string()
      .trim()
      .regex(/^[A-Z0-9]{4,12}$/i, 'Passcode must be 4–12 letters or digits')
      .optional(),
    inviteTtlMinutes: z.number().int().min(5).max(1440).default(120),
    hostConfirmedSafeVenue: z.literal(true, {
      errorMap: () => ({
        message: 'Host must confirm the venue is a private, hazard-free area.',
      }),
    }),
  })
  .superRefine((data, ctx) => {
    if (data.requirePasscode && !data.passcode) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['passcode'],
        message: 'Provide a 4–12 character passcode when passcode protection is enabled.',
      });
    }
    if (data.mode === 'duel_1v1' && data.teamSize !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['teamSize'],
        message: 'Duel 1v1 requires team size of 1 per side.',
      });
    }
    if (data.teamSize < 1 || data.teamSize > 8) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['teamSize'],
        message: 'Team size must be between 1v1 and 8v8 (1–8 per team).',
      });
    }
  });

export const RoomPlayerSchema = z.object({
  playerId: z.string().uuid(),
  displayName: z.string(),
  avatarId: AvatarIdSchema,
  team: z.enum(['wolves', 'eagles']),
  ready: z.boolean(),
  isHost: z.boolean(),
  joinedAt: z.string().datetime(),
});

export const RoomSummarySchema = z.object({
  id: z.string().uuid(),
  /** Visible human-friendly room code e.g. WOLF-7K9P-EAGLE (never sole auth!) */
  code: z.string().min(6).max(20),
  roomName: z.string(),
  hostPlayerId: z.string().uuid(),
  hostDisplayName: z.string(),
  mode: PlayableRoomModeSchema,
  teamSize: z.number().int().min(1).max(8),
  maxPlayers: z.number().int().min(2).max(16),
  mapId: z.string().default('outpost_ridge'),
  autoBalance: z.boolean().default(false),
  playerCount: z.number().int().nonnegative().default(1),
  teamsLocked: z.boolean().default(false),
  allowLateSpectator: z.boolean().default(false),
  matchDurationSec: z.number().int(),
  scoreLimit: z.number().int(),
  lootDensity: LootDensitySchema,
  missionType: MissionTypeSchema,
  hitZoneMode: HitZoneModeSchema.default('head_and_body'),
  coverMode: CoverModeSchema,
  arenaSafeRadiusMeters: z.number(),
  hasPasscode: z.boolean(),
  state: MatchStateSchema,
  lifecycleState: RoomLifecycleStateSchema.default('WAITING_FOR_PLAYERS'),
  createdAt: z.string().datetime(),
});

export const SignedInviteSchema = z.object({
  inviteId: z.string().uuid(),
  /** Opaque high-entropy URL token (>= 96 bits, e.g. 22-char base64url) */
  token: z.string().min(16),
  /** Full shareable URL: https://<deployed-domain>/room/<token> */
  inviteUrl: z.string().url(),
  visibleCode: z.string(),
  expiresAt: z.string().datetime(),
  hasPasscode: z.boolean(),
});

export const CreateRoomResponseSchema = z.object({
  room: RoomSummarySchema,
  invite: SignedInviteSchema,
  players: z.array(RoomPlayerSchema),
});

export const ResolveInviteRequestSchema = z.object({
  token: z.string().trim().min(16, 'Invite token is required'),
  passcode: z.string().trim().max(16).optional(),
});

export const JoinRoomRequestSchema = z.object({
  inviteToken: z.string().trim().min(16).optional(),
  visibleCode: z.string().trim().min(4).max(24).optional(),
  passcode: z.string().trim().max(16).optional(),
  team: z.enum(['wolves', 'eagles', 'auto']).default('auto'),
  ready: z.boolean().optional(),
});

export const HostRoomSettingsPatchSchema = z.object({
  roomName: z.string().trim().min(3).max(40).optional(),
  teamSize: z.number().int().min(1).max(8).optional(),
  mode: PlayableRoomModeSchema.optional(),
  mapId: z.string().trim().min(2).max(40).optional(),
  scoreLimit: z.number().int().min(1).max(5000).optional(),
  matchDurationSec: z.number().int().min(120).max(1200).optional(),
  lootDensity: LootDensitySchema.optional(),
  missionType: MissionTypeSchema.optional(),
  hitZoneMode: HitZoneModeSchema.optional(),
  allowLateSpectator: z.boolean().optional(),
  autoBalance: z.boolean().optional(),
  requirePasscode: z.boolean().optional(),
  passcode: z
    .string()
    .trim()
    .regex(/^[A-Z0-9]{4,12}$/i, 'Passcode must be 4–12 letters or digits')
    .optional(),
});

export const HostRoomActionRequestSchema = z.object({
  action: z.enum([
    'lock_teams',
    'unlock_teams',
    'kick_player',
    'start_match',
    'end_match',
    'restart_match',
    'close_room',
    'delete_room',
    'auto_balance',
    'update_settings',
  ]),
  targetPlayerId: z.string().uuid().optional(),
  settings: HostRoomSettingsPatchSchema.optional(),
});

export const ManagedRoomEntrySchema = z.object({
  room: RoomSummarySchema,
  players: z.array(RoomPlayerSchema),
  invite: SignedInviteSchema.nullable(),
  inviteStatus: z.enum(['active', 'revoked', 'expired', 'none']),
  matchInProgress: z.boolean(),
});

export const RoomLobbyResponseSchema = z.object({
  room: RoomSummarySchema,
  players: z.array(RoomPlayerSchema),
  invite: SignedInviteSchema.nullable().optional(),
  role: z.enum(['host', 'player', 'spectator']),
  matchInProgress: z.boolean(),
});

export const ResolveInviteResponseSchema = z.object({
  valid: z.boolean(),
  requiresPasscode: z.boolean(),
  passcodeVerified: z.boolean(),
  expiresAt: z.string().datetime(),
  roomId: z.string().uuid(),
  roomName: z.string(),
  mode: PlayableRoomModeSchema,
  teamSize: z.number().int(),
  maxPlayers: z.number().int(),
  playerCount: z.number().int(),
  state: MatchStateSchema,
  allowLateSpectator: z.boolean(),
  /** Full room details & player roster only provided when authorized */
  room: RoomSummarySchema.optional(),
  players: z.array(RoomPlayerSchema).optional(),
});

export type CreateRoomRequest = z.infer<typeof CreateRoomRequestSchema>;
export type RoomPlayer = z.infer<typeof RoomPlayerSchema>;
export type RoomSummary = z.infer<typeof RoomSummarySchema>;
export type SignedInvite = z.infer<typeof SignedInviteSchema>;
export type CreateRoomResponse = z.infer<typeof CreateRoomResponseSchema>;
export type ResolveInviteRequest = z.infer<typeof ResolveInviteRequestSchema>;
export type ResolveInviteResponse = z.infer<typeof ResolveInviteResponseSchema>;
export type JoinRoomRequest = z.infer<typeof JoinRoomRequestSchema>;
export type HostRoomActionRequest = z.infer<typeof HostRoomActionRequestSchema>;
export type HostRoomSettingsPatch = z.infer<typeof HostRoomSettingsPatchSchema>;
export type ManagedRoomEntry = z.infer<typeof ManagedRoomEntrySchema>;
export type RoomLobbyResponse = z.infer<typeof RoomLobbyResponseSchema>;
