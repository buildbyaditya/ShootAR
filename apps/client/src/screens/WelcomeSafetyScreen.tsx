import { useState } from 'react';
import { CheckCircle2, Lock, ShieldCheck, VideoOff } from 'lucide-react';
import { SAFETY_CHECKLIST_ITEMS } from '@wve/shared';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EagleCrestIcon, TeamBadge, WolfCrestIcon } from '../components/icons/TeamBadges';
import { useAuthStore } from '../store/useAuthStore';

interface WelcomeSafetyScreenProps {
  onContinue: () => void;
}

export function WelcomeSafetyScreen({ onContinue }: WelcomeSafetyScreenProps) {
  const setSafetyAcceptedLocally = useAuthStore((s) => s.setSafetyAcceptedLocally);
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});

  const allChecked = SAFETY_CHECKLIST_ITEMS.every((item) => Boolean(checkedIds[item.id]));

  const toggleItem = (id: string) => {
    setCheckedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleConfirm = () => {
    if (!allChecked) return;
    setSafetyAcceptedLocally(true);
    onContinue();
  };

  return (
    <div className="space-y-4">
      {/* Battle Royale Hero Splash */}
      <Card accent="gold" className="!p-0 overflow-hidden">
        <div className="br-hazard-bar flex items-center justify-between border-b border-amber-400/35 px-4 py-1.5">
          <span className="font-display text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300">
            SHOOTAR · REAL-TIME MULTIPLAYER AR
          </span>
          <span className="font-mono text-[10px] font-bold text-emerald-300">ON-DEVICE CAM</span>
        </div>

        <div className="p-5">
          <div className="flex items-center gap-4">
            <div className="flex shrink-0 items-center -space-x-2">
              <WolfCrestIcon size={50} />
              <EagleCrestIcon size={50} />
            </div>
            <div>
              <h1 className="font-hero text-5xl font-bold leading-[0.88] text-white">
                SHOOT<span className="text-amber-400">AR</span>
              </h1>
              <div className="mt-2 flex items-center gap-2">
                <TeamBadge team="wolves" compact />
                <span className="font-display text-xs font-bold text-slate-400">VS</span>
                <TeamBadge team="eagles" compact />
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            <div className="border border-white/10 bg-black/40 p-2">
              <VideoOff className="mx-auto h-4 w-4 text-cyan-300" />
              <div className="mt-1 font-display text-[10px] font-bold uppercase text-white">
                Local Cam
              </div>
            </div>
            <div className="border border-white/10 bg-black/40 p-2">
              <Lock className="mx-auto h-4 w-4 text-emerald-300" />
              <div className="mt-1 font-display text-[10px] font-bold uppercase text-white">
                Private Rooms
              </div>
            </div>
            <div className="border border-white/10 bg-black/40 p-2">
              <ShieldCheck className="mx-auto h-4 w-4 text-amber-300" />
              <div className="mt-1 font-display text-[10px] font-bold uppercase text-white">
                Safe Play
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* Compact Pre-Drop Safety Checklist (4 Mandatory Commitments) */}
      <Card accent="safe">
        <div className="flex items-center justify-between">
          <h2 className="font-hero text-2xl font-bold leading-none text-white">
            PRE-DROP <span className="text-emerald-400">CHECKLIST</span>
          </h2>
          <span className="font-mono text-[11px] font-bold text-emerald-300">
            {Object.values(checkedIds).filter(Boolean).length} / {SAFETY_CHECKLIST_ITEMS.length}
          </span>
        </div>

        <div className="mt-3 space-y-2">
          {SAFETY_CHECKLIST_ITEMS.map((item) => {
            const isChecked = Boolean(checkedIds[item.id]);
            return (
              <label
                key={item.id}
                className={`flex min-h-[48px] cursor-pointer items-center gap-3 border px-3 py-2.5 transition ${
                  isChecked
                    ? 'border-emerald-400/75 bg-emerald-500/12'
                    : 'border-slate-700/80 bg-black/40 hover:border-amber-400/50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={() => toggleItem(item.id)}
                  className="h-5 w-5 shrink-0 accent-emerald-400"
                />
                <span className="font-display text-xs font-bold uppercase tracking-wide text-white">
                  {item.title}
                </span>
              </label>
            );
          })}
        </div>

        <div className="mt-4">
          <Button
            fullWidth
            disabled={!allChecked}
            onClick={handleConfirm}
            data-testid="accept-safety-btn"
            className="!min-h-[54px] !text-base"
          >
            <CheckCircle2 className="h-5 w-5" />
            <span>{allChecked ? 'CONFIRM & DEPLOY' : 'CHECK ALL 4 TO CONTINUE'}</span>
          </Button>
        </div>
      </Card>
    </div>
  );
}
