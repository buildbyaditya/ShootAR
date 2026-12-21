import {
  ArrowRight,
  Camera,
  Crosshair,
  Flame,
  Link2,
  Package,
  PlusCircle,
  Sliders,
  Users,
  Zap,
} from 'lucide-react';
import { GAME_MODES, type GameModeId } from '@wve/shared';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { audioManager } from '../audio/AudioManager';

interface PlayModesScreenProps {
  onSelectModeForCreate: (mode: GameModeId) => void;
  onNavigatePath: (path: string) => void;
}

const DISPLAY_MODES: GameModeId[] = [
  'free_for_all',
  'duel_1v1',
  'squad_clash',
  'custom_nvn',
];

export function PlayModesScreen({
  onSelectModeForCreate,
  onNavigatePath,
}: PlayModesScreenProps) {
  const go = (path: string) => {
    void audioManager.unlockFromUserGesture();
    audioManager.playEvent('ui.click');
    onNavigatePath(path);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-hero text-3xl font-bold leading-none text-white">
          SELECT <span className="text-amber-400">DROP MODE</span>
        </h1>
        <div className="flex flex-wrap gap-1.5">
          <Button variant="wolves" onClick={() => go('/create-room')} className="!min-h-[38px] !px-3 text-xs">
            <PlusCircle className="h-3.5 w-3.5" />
            <span>Host</span>
          </Button>
          <Button variant="eagles" onClick={() => go('/join')} className="!min-h-[38px] !px-3 text-xs">
            <Link2 className="h-3.5 w-3.5" />
            <span>Join</span>
          </Button>
          <Button variant="secondary" onClick={() => go('/manage-rooms')} className="!min-h-[38px] !px-3 text-xs">
            <Sliders className="h-3.5 w-3.5 text-amber-300" />
            <span>Manage</span>
          </Button>
          <Button variant="secondary" onClick={() => go('/loadout')} className="!min-h-[38px] !px-3 text-xs">
            <Package className="h-3.5 w-3.5" />
            <span>Armory</span>
          </Button>
        </div>
      </div>

      {/* Featured Battle Royale Solo Banner */}
      <Card accent="gold" className="!p-0 overflow-hidden">
        <div className="br-hazard-bar px-4 py-1 text-[10px] font-display font-bold uppercase tracking-[0.2em] text-amber-300">
          FEATURED · 100 WAVES · 11 BOSSES
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <h2 className="font-hero text-4xl font-bold leading-none text-white">
            SOLO <span className="text-amber-400">ARENA</span>
          </h2>
          <div className="flex gap-2">
            <Button variant="primary" onClick={() => go('/arena/solo')}>
              <Zap className="h-4 w-4 fill-slate-950" />
              <span>Deploy</span>
            </Button>
            <Button variant="secondary" onClick={() => go('/arena/solo?tabletop=1')}>
              No-Cam
            </Button>
          </div>
        </div>
      </Card>

      {/* Instant Arenas */}
      <div className="grid grid-cols-3 gap-2.5">
        <Card accent="wolves" className="flex flex-col justify-between gap-2.5 !p-3">
          <Crosshair className="h-5 w-5 text-orange-400" />
          <div className="font-hero text-xl font-bold leading-none text-white">SHOOTING</div>
          <Button variant="wolves" fullWidth onClick={() => go('/arena/shooting')} className="!min-h-[38px] text-xs">
            Drop
          </Button>
        </Card>

        <Card accent="gold" className="flex flex-col justify-between gap-2.5 !p-3">
          <Flame className="h-5 w-5 text-amber-400" />
          <div className="font-hero text-xl font-bold leading-none text-white">ROYALE</div>
          <Button variant="primary" fullWidth onClick={() => go('/arena/battle-royale')} className="!min-h-[38px] text-xs">
            Drop
          </Button>
        </Card>

        <Card accent="eagles" className="flex flex-col justify-between gap-2.5 !p-3">
          <Camera className="h-5 w-5 text-cyan-300" />
          <div className="font-hero text-xl font-bold leading-none text-white">AR CAM</div>
          <Button variant="eagles" fullWidth onClick={() => go('/arena/ar-camera')} className="!min-h-[38px] text-xs">
            Open
          </Button>
        </Card>
      </div>

      {/* Private Squad Party Modes */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {DISPLAY_MODES.map((modeId) => {
          const spec = GAME_MODES[modeId];
          return (
            <Card key={modeId} className="flex items-center justify-between gap-2 !p-3.5">
              <div>
                <div className="font-hero text-2xl font-bold leading-none text-white">
                  {spec.name}
                </div>
                <span className="mt-1 inline-flex items-center gap-1 font-mono text-[11px] font-bold text-amber-300">
                  <Users className="h-3 w-3" />
                  {modeId === 'free_for_all'
                    ? '2–16 Players · Every Player for Themselves'
                    : spec.minTeamSize === spec.maxTeamSize
                      ? `${spec.minTeamSize}v${spec.minTeamSize}`
                      : `${spec.minTeamSize}v${spec.minTeamSize}–${spec.maxTeamSize}v${spec.maxTeamSize}`}
                </span>
              </div>
              <Button
                variant="secondary"
                onClick={() => {
                  void audioManager.unlockFromUserGesture();
                  audioManager.playEvent('ui.click');
                  onSelectModeForCreate(modeId);
                }}
                className="!min-h-[40px] !px-3.5 text-xs"
              >
                <span>Host</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
