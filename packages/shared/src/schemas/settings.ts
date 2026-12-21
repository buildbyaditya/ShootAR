import { z } from 'zod';

export const HandednessSchema = z.enum(['right', 'left']);

export const ColorBlindModeSchema = z.enum([
  'none',
  'protanopia',
  'deuteranopia',
  'tritanopia',
]);

export const ReticleStyleSchema = z.enum(['dot_ring', 'cross_brackets', 'chevron_pulse']);

export const CameraQualitySchema = z.enum(['low', 'balanced', 'high']);
export const GraphicsQualitySchema = z.enum(['low', 'balanced', 'high']);
export const EffectsQualitySchema = z.enum(['low', 'balanced', 'high']);

export const PreferredArModeSchema = z.enum(['webxr', 'camera_overlay', 'tabletop']);

export const PlayerSettingsSchema = z.object({
  sensitivity: z.number().min(0.2).max(2.5).default(1.0),
  horizontalSensitivity: z.number().min(0.2).max(2.5).default(1.0),
  verticalSensitivity: z.number().min(0.2).max(2.5).default(0.95),
  gyroEnabled: z.boolean().default(true),
  gyroScale: z.number().min(0.2).max(2.0).default(1.0),
  handedness: HandednessSchema.default('right'),
  hapticsEnabled: z.boolean().default(true),

  // Camera, Graphics & AR preferences
  cameraQuality: CameraQualitySchema.default('balanced'),
  graphicsQuality: GraphicsQualitySchema.default('balanced'),
  effectsQuality: EffectsQualitySchema.default('balanced'),
  preferredArMode: PreferredArModeSchema.default('camera_overlay'),
  hudScale: z.number().min(0.75).max(1.4).default(1.0),
  buttonOpacity: z.number().min(0.35).max(1.0).default(0.85),
  developerDebugEnabled: z.boolean().default(false),

  // Audio mix buses & accessibility
  audioMasterVolume: z.number().min(0).max(1).default(0.8),
  audioMusicVolume: z.number().min(0).max(1).default(0.45),
  audioSfxVolume: z.number().min(0).max(1).default(0.85),
  audioUiVolume: z.number().min(0).max(1).default(0.7),
  audioAnnouncerVolume: z.number().min(0).max(1).default(0.9),
  audioVoiceChatVolume: z.number().min(0).max(1).default(0.8),
  audioMuted: z.boolean().default(false),
  audioReducedStimulation: z.boolean().default(false),
  audioMonoOutput: z.boolean().default(false),
  audioSubtitlesEnabled: z.boolean().default(true),
  audioLowHealthPulseEnabled: z.boolean().default(true),
  /**
   * Optional Push-to-Talk voice chat. Always OFF by default;
   * raw microphone capture is never enabled unless explicitly opted in.
   */
  voiceChatPushToTalkEnabled: z.boolean().default(false),

  // Visual accessibility
  reducedMotion: z.boolean().default(false),
  highContrast: z.boolean().default(false),
  colorBlindMode: ColorBlindModeSchema.default('none'),
  reticleSize: z.number().min(0.75).max(1.75).default(1.0),
  reticleStyle: ReticleStyleSchema.default('cross_brackets'),
  /**
   * Manual aim is the default (0 = pure manual precision aiming; no auto-aim or auto-shoot).
   */
  aimAssistStrength: z.number().min(0).max(100).default(0),
  showIconBadgesAlways: z.boolean().default(true),
});

export type PlayerSettings = z.infer<typeof PlayerSettingsSchema>;

export const DEFAULT_PLAYER_SETTINGS: PlayerSettings = PlayerSettingsSchema.parse({});

/**
 * Safely validates partial/untrusted settings from localStorage or network,
 * falling back to defaults for any invalid or out-of-range fields.
 */
export function sanitizePlayerSettings(raw: unknown): PlayerSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PLAYER_SETTINGS };
  const input = raw as Record<string, unknown>;
  const safe: Record<string, unknown> = { ...DEFAULT_PLAYER_SETTINGS };
  const shape = PlayerSettingsSchema.shape;
  for (const key of Object.keys(shape) as Array<keyof typeof shape>) {
    if (key in input) {
      const parsed = shape[key].safeParse(input[key]);
      if (parsed.success) {
        safe[key] = parsed.data;
      }
    }
  }
  return PlayerSettingsSchema.parse(safe);
}
