import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'wolves' | 'eagles' | 'secondary' | 'danger' | 'ghost';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  fullWidth?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<Variant, string> = {
  // Battle Royale Signature Metallic Gold-Amber DEPLOY CTA
  primary:
    'bg-gradient-to-r from-[#FFE169] via-[#FFB800] to-[#F59E0B] text-slate-950 shadow-[0_6px_24px_rgba(255,184,0,0.38)]',
  // Wolves Tactical Crimson-Ember
  wolves:
    'bg-gradient-to-r from-[#FF6B2B] via-[#FF4D1C] to-[#DC2626] text-white shadow-[0_6px_22px_rgba(255,77,28,0.35)]',
  // Eagles Storm-Zone Electric Cyan
  eagles:
    'bg-gradient-to-r from-[#38F8FF] via-[#00C2FF] to-[#0284C7] text-slate-950 shadow-[0_6px_22px_rgba(0,194,255,0.35)]',
  // Armored Brushed Steel Tactical Button
  secondary:
    'bg-gradient-to-b from-[#1E293B] to-[#0F172A] text-slate-100 border border-slate-500/45 hover:border-amber-400/70',
  // High-Alert Tactical Caution
  danger:
    'bg-gradient-to-r from-[#FB7185] to-[#E11D48] text-white shadow-[0_6px_20px_rgba(225,29,72,0.38)]',
  // Subtle Gunmetal Ghost
  ghost:
    'bg-white/5 text-slate-200 hover:bg-white/10 border border-white/10 hover:border-white/25',
};

export function Button({
  variant = 'primary',
  fullWidth = false,
  className = '',
  style,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={rest.type ?? 'button'}
      className={`br-btn inline-flex min-h-[48px] items-center justify-center gap-2 px-5 py-2.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 disabled:cursor-not-allowed disabled:opacity-40 ${VARIANT_CLASSES[variant]} ${fullWidth ? 'w-full' : ''} ${className}`}
      style={style}
      {...rest}
    >
      <span className="relative z-10 inline-flex items-center justify-center gap-2">{children}</span>
    </button>
  );
}
