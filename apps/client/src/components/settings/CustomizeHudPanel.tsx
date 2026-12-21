import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Crosshair,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  Save,
  Sliders,
  Zap,
} from 'lucide-react';
import {
  useHudLayoutStore,
  type CustomizableControlId,
} from '../../store/useHudLayoutStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { audioManager } from '../../audio/AudioManager';
import {
  GlassButton,
  GlassPanel,
  GlassSlider,
  GlassToggle,
} from '../glass/LiquidGlass';

const CONTROL_LABELS: Record<CustomizableControlId, string> = {
  fire: 'FIRE Button',
  reload: 'RELOAD Button',
  weaponSwitch: 'WEAPON Switch',
};

export function CustomizeHudPanel() {
  const {
    layout,
    storageAvailable,
    updateControl,
    patchLayout,
    setHandedness,
    saveLayout,
    resetLayout,
    applyDefaultLayout,
  } = useHudLayoutStore();
  const patchSettings = useSettingsStore((s) => s.patchSettings);

  const [selected, setSelected] = useState<CustomizableControlId>('fire');
  const [testing, setTesting] = useState(false);
  const [testLog, setTestLog] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const previewRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<CustomizableControlId | null>(null);

  const selCtrl = layout.controls[selected];

  const handlePointerMovePreview = (e: React.PointerEvent<HTMLDivElement>) => {
    const id = draggingRef.current;
    const box = previewRef.current;
    if (!id || !box || testing) return;
    const rect = box.getBoundingClientRect();
    const xPct = Math.round(Math.max(8, Math.min(92, ((e.clientX - rect.left) / rect.width) * 100)));
    const yPct = Math.round(Math.max(20, Math.min(90, ((e.clientY - rect.top) / rect.height) * 100)));
    updateControl(id, { xPct, yPct });
  };

  const handleSave = () => {
    saveLayout();
    patchSettings({
      hudScale: layout.hudScale,
      buttonOpacity: layout.opacity,
      handedness: layout.handedness,
    });
    audioManager.playEvent('ui.ready');
    setFeedback(storageAvailable ? 'HUD layout saved.' : 'HUD layout applied.');
  };

  return (
    <GlassPanel className="space-y-4 p-4" data-testid="customize-hud-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4 text-cyan-300" />
          <h2 className="font-display text-base font-bold uppercase text-white">
            Customize HUD
          </h2>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <GlassButton
            tone={testing ? 'cyan' : 'default'}
            size="sm"
            onClick={() => {
              setTesting((v) => !v);
              setTestLog(testing ? null : 'Test Mode');
            }}
            data-testid="test-controls-btn"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{testing ? 'Done' : 'Test Controls'}</span>
          </GlassButton>
          <GlassButton
            size="sm"
            onClick={() => {
              applyDefaultLayout();
              setFeedback('Default applied.');
            }}
            data-testid="default-layout-btn"
          >
            <span>Default</span>
          </GlassButton>
          <GlassButton
            size="sm"
            onClick={() => {
              resetLayout();
              patchSettings({ handedness: 'right', hudScale: 1.0, buttonOpacity: 0.88 });
              setFeedback('Layout reset.');
            }}
            data-testid="reset-layout-btn"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </GlassButton>
          <GlassButton
            tone="accent"
            size="sm"
            onClick={handleSave}
            data-testid="save-layout-btn"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Save Layout</span>
          </GlassButton>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          data-testid="hud-layout-feedback"
          className="flex items-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-100"
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-300" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Live Preview (FIRE · RELOAD · WEAPON only — ZERO Joystick) */}
      <div
        ref={previewRef}
        data-testid="hud-live-preview"
        onPointerMove={handlePointerMovePreview}
        onPointerUp={() => {
          draggingRef.current = null;
        }}
        onPointerLeave={() => {
          draggingRef.current = null;
        }}
        className="relative h-52 w-full touch-none select-none overflow-hidden rounded-2xl border border-cyan-300/35 bg-gradient-to-b from-slate-800/80 via-slate-900/85 to-slate-950"
      >
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-55">
          <Crosshair className="h-7 w-7 text-white" />
        </div>

        {testLog && (
          <div
            role="status"
            data-testid="hud-test-log"
            className="pointer-events-none absolute right-2.5 top-2 rounded-full border border-emerald-400/50 bg-black/75 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300"
          >
            {testLog}
          </div>
        )}

        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            setSelected('fire');
            if (testing) {
              setTestLog('FIRE');
              audioManager.playEvent('weapon.fire');
            } else {
              draggingRef.current = 'fire';
            }
          }}
          style={{
            left: `${layout.controls.fire.xPct}%`,
            top: `${layout.controls.fire.yPct}%`,
            opacity: layout.opacity,
            transform: `translate(-50%, -50%) scale(${layout.controls.fire.scale * layout.hudScale * 0.78})`,
          }}
          className={`liquid-glass liquid-glass-accent absolute flex h-20 w-20 flex-col items-center justify-center rounded-full text-xs font-display font-bold text-white ${
            selected === 'fire' && !testing ? 'ring-2 ring-cyan-300' : ''
          }`}
        >
          <Zap className="h-5 w-5" />
          <span>FIRE</span>
        </button>

        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            setSelected('reload');
            if (testing) {
              setTestLog('RELOAD');
              audioManager.playEvent('weapon.reload_start');
            } else {
              draggingRef.current = 'reload';
            }
          }}
          style={{
            left: `${layout.controls.reload.xPct}%`,
            top: `${layout.controls.reload.yPct}%`,
            opacity: layout.opacity,
            transform: `translate(-50%, -50%) scale(${layout.controls.reload.scale * layout.hudScale * 0.78})`,
          }}
          className={`liquid-glass absolute flex h-14 w-14 flex-col items-center justify-center rounded-full text-[9px] font-display font-bold text-white ${
            selected === 'reload' && !testing ? 'ring-2 ring-amber-300' : ''
          }`}
        >
          <RotateCw className="h-4 w-4" />
          <span>RELOAD</span>
        </button>

        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            setSelected('weaponSwitch');
            if (testing) {
              setTestLog('WEAPON');
              audioManager.playEvent('weapon.swap');
            } else {
              draggingRef.current = 'weaponSwitch';
            }
          }}
          style={{
            left: `${layout.controls.weaponSwitch.xPct}%`,
            top: `${layout.controls.weaponSwitch.yPct}%`,
            opacity: layout.opacity,
            transform: `translate(-50%, -50%) scale(${layout.controls.weaponSwitch.scale * layout.hudScale * 0.78})`,
          }}
          className={`liquid-glass absolute flex h-14 w-14 flex-col items-center justify-center rounded-full text-[9px] font-display font-bold text-white ${
            selected === 'weaponSwitch' && !testing ? 'ring-2 ring-amber-300' : ''
          }`}
        >
          <Repeat className="h-4 w-4 text-cyan-300" />
          <span>WEAPON</span>
        </button>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        {(['fire', 'reload', 'weaponSwitch'] as CustomizableControlId[]).map((id) => (
          <GlassButton
            key={id}
            size="sm"
            tone={selected === id ? 'cyan' : 'default'}
            onClick={() => setSelected(id)}
            data-testid={`select-hud-ctrl-${id}`}
          >
            {CONTROL_LABELS[id].split(' ')[0]}
          </GlassButton>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <GlassSlider
          id="ctrlSize"
          label={`${CONTROL_LABELS[selected]} Size`}
          value={selCtrl.scale}
          min={0.75}
          max={1.45}
          step={0.05}
          valueDisplay={`${Math.round(selCtrl.scale * 100)}%`}
          onChange={(scale) => updateControl(selected, { scale })}
        />
        <GlassSlider
          id="ctrlPosX"
          label="Horizontal Position"
          value={selCtrl.xPct}
          min={8}
          max={92}
          step={1}
          valueDisplay={`${selCtrl.xPct}%`}
          onChange={(xPct) => updateControl(selected, { xPct })}
        />
        <GlassSlider
          id="ctrlPosY"
          label="Vertical Position"
          value={selCtrl.yPct}
          min={20}
          max={90}
          step={1}
          valueDisplay={`${selCtrl.yPct}%`}
          onChange={(yPct) => updateControl(selected, { yPct })}
        />
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <GlassSlider
          id="hudGlobalScale"
          label="HUD Scale"
          value={layout.hudScale}
          min={0.75}
          max={1.4}
          step={0.05}
          valueDisplay={`${Math.round(layout.hudScale * 100)}%`}
          onChange={(hudScale) => {
            patchLayout({ hudScale });
            patchSettings({ hudScale });
          }}
        />
        <GlassSlider
          id="hudOpacity"
          label="Button Opacity"
          value={layout.opacity}
          min={0.35}
          max={1.0}
          step={0.05}
          valueDisplay={`${Math.round(layout.opacity * 100)}%`}
          onChange={(opacity) => {
            patchLayout({ opacity });
            patchSettings({ buttonOpacity: opacity });
          }}
        />
      </div>

      <GlassToggle
        id="hudLeftHanded"
        label="Left-Handed Layout"
        checked={layout.handedness === 'left'}
        onChange={(left) => {
          const h = left ? 'left' : 'right';
          setHandedness(h);
          patchSettings({ handedness: h });
        }}
      />
    </GlassPanel>
  );
}
