import { useState } from 'react';
import { CheckCircle2, MicOff, RotateCcw, Save, VolumeX } from 'lucide-react';
import type {
  CameraQualitySchema,
  ColorBlindModeSchema,
  EffectsQualitySchema,
  GraphicsQualitySchema,
  PreferredArModeSchema,
  ReticleStyleSchema,
} from '@wve/shared';
import type { z } from 'zod';
import { apiClient } from '../lib/api';
import { useAuthStore } from '../store/useAuthStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useDebugStore } from '../store/useDebugStore';
import { audioManager } from '../audio/AudioManager';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Slider } from '../components/ui/Slider';
import { Toggle } from '../components/ui/Toggle';
import { ReticlePreview } from '../components/layout/ReticlePreview';
import { AudioTestLab } from '../components/audio/AudioTestLab';
import { CustomizeHudPanel } from '../components/settings/CustomizeHudPanel';

type ColorBlindMode = z.infer<typeof ColorBlindModeSchema>;
type ReticleStyle = z.infer<typeof ReticleStyleSchema>;
type CameraQuality = z.infer<typeof CameraQualitySchema>;
type GraphicsQuality = z.infer<typeof GraphicsQualitySchema>;
type EffectsQuality = z.infer<typeof EffectsQualitySchema>;
type PreferredArMode = z.infer<typeof PreferredArModeSchema>;

export function SettingsScreen() {
  const token = useAuthStore((s) => s.token);
  const {
    settings,
    syncStatus,
    storageAvailable,
    patchSettings,
    resetSettings,
    markSavedLocal,
    setSyncStatus,
  } = useSettingsStore();

  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const handleSave = async () => {
    markSavedLocal();
    if (token) {
      setSyncStatus('saving');
      try {
        await apiClient.saveSettings(token, settings);
        setSyncStatus('saved');
        setSaveFeedback('Settings saved locally and synced to your player profile.');
        audioManager.playEvent('ui.ready');
        return;
      } catch {
        setSyncStatus('offline');
      }
    }
    setSaveFeedback(
      storageAvailable
        ? 'Settings saved locally on this device.'
        : 'Settings applied for this session (browser storage restricted).',
    );
    audioManager.playEvent('ui.ready');
  };

  const handleReset = () => {
    resetSettings();
    setSaveFeedback('Settings reset to safe defaults.');
    audioManager.playEvent('ui.click');
  };

  const previewVolumeTick = () => {
    void audioManager.unlockFromUserGesture();
    audioManager.playEvent('ui.volume_preview');
  };

  return (
    <div className="space-y-5" data-testid="settings-screen">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-hero text-3xl font-bold leading-none text-white">SETTINGS</h1>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={handleReset} data-testid="reset-settings-btn">
            <RotateCcw className="h-4 w-4" />
            <span>Reset to Defaults</span>
          </Button>
          <Button
            onClick={() => void handleSave()}
            disabled={syncStatus === 'saving'}
            data-testid="save-settings-btn"
          >
            {syncStatus === 'saved' ? <CheckCircle2 className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            <span>{syncStatus === 'saving' ? 'Saving...' : 'Save Settings'}</span>
          </Button>
        </div>
      </div>

      {saveFeedback && (
        <div
          role="status"
          data-testid="settings-save-feedback"
          className="flex items-center gap-2 rounded-xl border border-emerald-400/55 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-semibold text-emerald-100"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
          <span>{saveFeedback}</span>
        </div>
      )}

      <ReticlePreview settings={settings} />

      {/* Dedicated Custom Control Hub: Settings -> Controls -> Customize HUD */}
      <CustomizeHudPanel />

      {/* Camera, Graphics & AR Mode Preferences */}
      <Card className="space-y-3">
        <h2 className="font-display text-base font-bold text-cyan-200">
          Camera, Graphics & Preferred Game Mode
        </h2>

        <div>
          <label htmlFor="preferredArMode" className="block text-sm font-semibold text-slate-50">
            Preferred Game Mode
          </label>
          <select
            id="preferredArMode"
            value={settings.preferredArMode}
            onChange={(e) =>
              patchSettings({ preferredArMode: e.target.value as PreferredArMode })
            }
            className="mt-1.5 w-full min-h-[46px] rounded-xl border border-sky-300/30 bg-slate-950 px-3 text-sm text-white"
          >
            <option value="webxr">WebXR Immersive AR (auto-falls back if unsupported)</option>
            <option value="camera_overlay">Camera Overlay Mode (Rear Camera + 3D Holograms)</option>
            <option value="tabletop">Tabletop Simulator Mode (No Camera Required)</option>
          </select>
        </div>

        <div>
          <label htmlFor="cameraQuality" className="block text-sm font-semibold text-slate-50">
            Camera Quality
          </label>
          <select
            id="cameraQuality"
            value={settings.cameraQuality}
            onChange={(e) =>
              patchSettings({ cameraQuality: e.target.value as CameraQuality })
            }
            className="mt-1.5 w-full min-h-[46px] rounded-xl border border-sky-300/30 bg-slate-950 px-3 text-sm text-white"
          >
            <option value="low">Low (360p · Best Battery & Older Phones)</option>
            <option value="balanced">Balanced (720p · Recommended)</option>
            <option value="high">High (1080p · Sharpest AR Overlay)</option>
          </select>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="graphicsQuality" className="block text-sm font-semibold text-slate-50">
              Graphics Quality
            </label>
            <select
              id="graphicsQuality"
              value={settings.graphicsQuality}
              onChange={(e) =>
                patchSettings({ graphicsQuality: e.target.value as GraphicsQuality })
              }
              className="mt-1.5 w-full min-h-[46px] rounded-xl border border-sky-300/30 bg-slate-950 px-3 text-sm text-white"
            >
              <option value="low">Low (Battery Saver)</option>
              <option value="balanced">Balanced (60 FPS Mobile)</option>
              <option value="high">High (Max PBR Reflections)</option>
            </select>
          </div>

          <div>
            <label htmlFor="effectsQuality" className="block text-sm font-semibold text-slate-50">
              Effects Quality
            </label>
            <select
              id="effectsQuality"
              value={settings.effectsQuality}
              onChange={(e) =>
                patchSettings({ effectsQuality: e.target.value as EffectsQuality })
              }
              className="mt-1.5 w-full min-h-[46px] rounded-xl border border-sky-300/30 bg-slate-950 px-3 text-sm text-white"
            >
              <option value="low">Low (Reduced Particles)</option>
              <option value="balanced">Balanced (Pooled VFX)</option>
              <option value="high">High (Full Debris & Muzzle Light)</option>
            </select>
          </div>
        </div>
      </Card>

      {/* Controls, Sensitivity & Accessibility Aim Assist */}
      <Card className="space-y-2">
        <h2 className="font-display text-base font-bold text-cyan-200">
          Controls, Sensitivity & Aim Assist
        </h2>

        <Slider
          id="horizontalSensitivity"
          label="Horizontal Sensitivity"
          value={settings.horizontalSensitivity}
          min={0.2}
          max={2.5}
          step={0.05}
          valueDisplay={`${settings.horizontalSensitivity.toFixed(2)}x`}
          onChange={(horizontalSensitivity) =>
            patchSettings({ horizontalSensitivity, sensitivity: horizontalSensitivity })
          }
        />

        <Slider
          id="verticalSensitivity"
          label="Vertical Sensitivity"
          value={settings.verticalSensitivity}
          min={0.2}
          max={2.5}
          step={0.05}
          valueDisplay={`${settings.verticalSensitivity.toFixed(2)}x`}
          onChange={(verticalSensitivity) => patchSettings({ verticalSensitivity })}
        />

        <Toggle
          id="gyroEnabled"
          label="Gyroscope & Accelerometer Motion"
          checked={settings.gyroEnabled}
          onChange={(gyroEnabled) => patchSettings({ gyroEnabled })}
        />

        <Slider
          id="gyroScale"
          label="Gyroscope Sensitivity"
          value={settings.gyroScale}
          min={0.2}
          max={2.0}
          step={0.05}
          valueDisplay={`${settings.gyroScale.toFixed(2)}x`}
          onChange={(gyroScale) => patchSettings({ gyroScale })}
        />

        <Toggle
          id="leftHandedControls"
          label="Left-Handed Controls"
          checked={settings.handedness === 'left'}
          onChange={(isLeft) => patchSettings({ handedness: isLeft ? 'left' : 'right' })}
        />

        <Slider
          id="aimAssistStrength"
          label="Aim-Assist Accessibility Level"
          value={settings.aimAssistStrength}
          min={0}
          max={100}
          step={5}
          valueDisplay={`${settings.aimAssistStrength}%`}
          onChange={(aimAssistStrength) => patchSettings({ aimAssistStrength })}
        />
      </Card>

      {/* Audio Mix Buses & Accessibility Audio */}
      <Card className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-cyan-200">
            Audio Mix & Haptics
          </h2>
          {settings.audioMuted && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/60 bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
              <VolumeX className="h-3.5 w-3.5" /> Muted
            </span>
          )}
        </div>

        <Slider
          id="audioMasterVolume"
          label="Master Volume"
          value={settings.audioMasterVolume}
          min={0}
          max={1}
          step={0.05}
          valueDisplay={`${Math.round(settings.audioMasterVolume * 100)}%`}
          onChange={(audioMasterVolume) => {
            patchSettings({ audioMasterVolume });
            previewVolumeTick();
          }}
        />

        <Slider
          id="audioMusicVolume"
          label="Music Volume"
          value={settings.audioMusicVolume}
          min={0}
          max={1}
          step={0.05}
          valueDisplay={`${Math.round(settings.audioMusicVolume * 100)}%`}
          onChange={(audioMusicVolume) => patchSettings({ audioMusicVolume })}
        />

        <Slider
          id="audioSfxVolume"
          label="SFX Volume"
          value={settings.audioSfxVolume}
          min={0}
          max={1}
          step={0.05}
          valueDisplay={`${Math.round(settings.audioSfxVolume * 100)}%`}
          onChange={(audioSfxVolume) => {
            patchSettings({ audioSfxVolume });
            previewVolumeTick();
          }}
        />

        <Slider
          id="audioAnnouncerVolume"
          label="Announcer Volume"
          value={settings.audioAnnouncerVolume}
          min={0}
          max={1}
          step={0.05}
          valueDisplay={`${Math.round(settings.audioAnnouncerVolume * 100)}%`}
          onChange={(audioAnnouncerVolume) => patchSettings({ audioAnnouncerVolume })}
        />

        <Toggle
          id="hapticsEnabled"
          label="Haptics"
          checked={settings.hapticsEnabled}
          onChange={(hapticsEnabled) => patchSettings({ hapticsEnabled })}
        />

        <Toggle
          id="audioMuted"
          label="Mute All Audio"
          checked={settings.audioMuted}
          onChange={(audioMuted) => patchSettings({ audioMuted })}
        />

        <Toggle
          id="audioReducedStimulation"
          label="Reduced-Stimulation Audio"
          checked={settings.audioReducedStimulation}
          onChange={(audioReducedStimulation) => patchSettings({ audioReducedStimulation })}
        />

        <Toggle
          id="audioMonoOutput"
          label="Mono Audio Output"
          checked={settings.audioMonoOutput}
          onChange={(audioMonoOutput) => patchSettings({ audioMonoOutput })}
        />

        <Toggle
          id="audioSubtitlesEnabled"
          label="Subtitles & Critical Sound Captions"
          checked={settings.audioSubtitlesEnabled}
          onChange={(audioSubtitlesEnabled) => patchSettings({ audioSubtitlesEnabled })}
        />

        <Toggle
          id="audioLowHealthPulseEnabled"
          label="Low-Health Synth Pulse"
          checked={settings.audioLowHealthPulseEnabled}
          onChange={(audioLowHealthPulseEnabled) => patchSettings({ audioLowHealthPulseEnabled })}
        />

        <div className="mt-2 rounded-xl border border-sky-300/20 bg-slate-950/65 p-3">
          <Toggle
            id="voiceChatPushToTalkEnabled"
            label="Optional Push-to-Talk Voice Chat"
            description="Off by default. Microphone capture is never enabled unless you opt in."
            checked={settings.voiceChatPushToTalkEnabled}
            onChange={(voiceChatPushToTalkEnabled) =>
              patchSettings({ voiceChatPushToTalkEnabled })
            }
          />
          {!settings.voiceChatPushToTalkEnabled && (
            <div className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300">
              <MicOff className="h-3.5 w-3.5" /> Microphone strictly disabled
            </div>
          )}
        </div>
      </Card>

      {/* Visual Accessibility */}
      <Card className="space-y-3">
        <h2 className="font-display text-base font-bold text-cyan-200">
          HUD, Reticle & Color-Blind Accessibility
        </h2>

        <div>
          <span className="block text-sm font-semibold text-slate-50">Reticle Style</span>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {(
              [
                ['cross_brackets', 'Cross Brackets'],
                ['dot_ring', 'Dot Ring'],
                ['chevron_pulse', 'Chevron'],
              ] as [ReticleStyle, string][]
            ).map(([styleId, label]) => (
              <button
                key={styleId}
                type="button"
                aria-pressed={settings.reticleStyle === styleId}
                onClick={() => patchSettings({ reticleStyle: styleId })}
                className={`min-h-[44px] rounded-xl border px-2 text-xs font-bold transition ${
                  settings.reticleStyle === styleId
                    ? 'border-cyan-300 bg-cyan-400/20 text-white'
                    : 'border-sky-300/20 bg-slate-950/60 text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <Slider
          id="reticleSize"
          label="Reticle Size"
          value={settings.reticleSize}
          min={0.75}
          max={1.75}
          step={0.05}
          valueDisplay={`${Math.round(settings.reticleSize * 100)}%`}
          onChange={(reticleSize) => patchSettings({ reticleSize })}
        />

        <div>
          <label htmlFor="colorBlindMode" className="block text-sm font-semibold text-slate-50">
            Color-Blind Team Palette
          </label>
          <select
            id="colorBlindMode"
            value={settings.colorBlindMode}
            onChange={(e) =>
              patchSettings({ colorBlindMode: e.target.value as ColorBlindMode })
            }
            className="mt-1.5 w-full min-h-[46px] rounded-xl border border-sky-300/30 bg-slate-950 px-3 text-sm text-white"
          >
            <option value="none">Default (Ember Red/Orange vs Cyan/Blue)</option>
            <option value="protanopia">Protanopia (Amber Gold vs Vivid Blue)</option>
            <option value="deuteranopia">Deuteranopia (Amber Gold vs Vivid Blue)</option>
            <option value="tritanopia">Tritanopia (Coral Rose vs Bright Teal)</option>
          </select>
        </div>

        <Toggle
          id="highContrast"
          label="High-Contrast HUD"
          checked={settings.highContrast}
          onChange={(highContrast) => patchSettings({ highContrast })}
        />

        <Toggle
          id="reducedMotion"
          label="Reduced Motion"
          checked={settings.reducedMotion}
          onChange={(reducedMotion) => patchSettings({ reducedMotion })}
        />

        <Toggle
          id="developerDebugEnabled"
          label="Developer Debug Telemetry"
          checked={settings.developerDebugEnabled}
          onChange={(developerDebugEnabled) => {
            patchSettings({ developerDebugEnabled });
            useDebugStore.setState({ panelOpen: developerDebugEnabled });
          }}
        />
      </Card>

      <AudioTestLab />
    </div>
  );
}
