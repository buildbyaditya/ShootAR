import { useState, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode } from 'react';

export type GlassTone = 'default' | 'accent' | 'cyan' | 'danger';

function toneClass(tone: GlassTone): string {
  if (tone === 'accent') return 'liquid-glass liquid-glass-accent';
  if (tone === 'cyan') return 'liquid-glass liquid-glass-cyan';
  if (tone === 'danger') return 'liquid-glass liquid-glass-danger';
  return 'liquid-glass';
}

export interface GlassPanelProps extends HTMLAttributes<HTMLDivElement> {
  tone?: GlassTone;
  children: ReactNode;
}

export function GlassPanel({
  tone = 'default',
  className = '',
  children,
  ...rest
}: GlassPanelProps) {
  return (
    <div
      className={`${toneClass(tone)} rounded-2xl text-white ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface GlassButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: GlassTone;
  size?: 'sm' | 'md' | 'lg';
  children: ReactNode;
}

export function GlassButton({
  tone = 'default',
  size = 'md',
  className = '',
  children,
  ...rest
}: GlassButtonProps) {
  const sizeCls =
    size === 'sm'
      ? 'min-h-[38px] px-3 text-xs'
      : size === 'lg'
        ? 'min-h-[54px] px-5 text-sm'
        : 'min-h-[44px] px-4 text-xs';

  return (
    <button
      type={rest.type ?? 'button'}
      className={`${toneClass(tone)} inline-flex items-center justify-center gap-1.5 rounded-full font-display font-bold uppercase tracking-wider text-white transition active:scale-95 disabled:opacity-40 ${sizeCls} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export interface GlassIconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: GlassTone;
  label?: string;
  diameterPx?: number;
  icon: ReactNode;
}

export function GlassIconButton({
  tone = 'default',
  label,
  diameterPx = 56,
  icon,
  className = '',
  style,
  ...rest
}: GlassIconButtonProps) {
  return (
    <button
      type={rest.type ?? 'button'}
      style={{ width: diameterPx, height: diameterPx, ...style }}
      className={`${toneClass(tone)} flex flex-col items-center justify-center rounded-full font-display font-bold uppercase tracking-wider text-white transition active:scale-90 disabled:opacity-40 ${className}`}
      {...rest}
    >
      {icon}
      {label && <span className="mt-0.5 text-[9px] leading-none">{label}</span>}
    </button>
  );
}

export interface GlassControlClusterProps extends HTMLAttributes<HTMLDivElement> {
  gapPx?: number;
  direction?: 'row' | 'col';
  children: ReactNode;
}

export function GlassControlCluster({
  gapPx = 10,
  direction = 'row',
  className = '',
  style,
  children,
  ...rest
}: GlassControlClusterProps) {
  return (
    <div
      style={{ gap: gapPx, ...style }}
      className={`flex items-center ${direction === 'col' ? 'flex-col' : 'flex-row'} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface GlassSliderProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  valueDisplay: string;
  onChange: (next: number) => void;
}

export function GlassSlider({
  id,
  label,
  value,
  min,
  max,
  step,
  valueDisplay,
  onChange,
}: GlassSliderProps) {
  return (
    <div className="liquid-glass rounded-xl px-3 py-2.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <label htmlFor={id} className="font-display font-bold uppercase tracking-wide text-white">
          {label}
        </label>
        <span className="font-mono text-xs font-bold text-cyan-200 tabular-nums">{valueDisplay}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1.5 h-2 w-full cursor-pointer accent-cyan-300"
      />
    </div>
  );
}

export interface GlassToggleProps {
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

export function GlassToggle({ id, label, description, checked, onChange }: GlassToggleProps) {
  return (
    <div className="liquid-glass flex items-center justify-between gap-3 rounded-xl px-3 py-2.5">
      <div className="min-w-0">
        <label htmlFor={id} className="block font-display text-xs font-bold uppercase text-white">
          {label}
        </label>
        {description && <p className="mt-0.5 text-[11px] text-slate-300">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition ${
          checked
            ? 'border-cyan-200 bg-cyan-400/80'
            : 'border-white/25 bg-slate-900/80'
        }`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

export interface GlassRadialItem {
  id: string;
  label: string;
  icon: ReactNode;
  disabled?: boolean;
  active?: boolean;
  onSelect: () => void;
}

export interface GlassRadialMenuProps {
  triggerIcon: ReactNode;
  triggerLabel?: string;
  items: GlassRadialItem[];
  className?: string;
}

export function GlassRadialMenu({
  triggerIcon,
  triggerLabel = 'CTX',
  items,
  className = '',
}: GlassRadialMenuProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className={`relative inline-flex items-center justify-center ${className}`}>
      {open && (
        <div
          role="menu"
          className="absolute bottom-14 right-0 z-30 flex flex-col gap-1.5"
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                item.onSelect();
                setOpen(false);
              }}
              className={`liquid-glass inline-flex min-h-[38px] items-center gap-2 whitespace-nowrap rounded-full px-3 text-[11px] font-display font-bold uppercase tracking-wider text-white transition active:scale-95 disabled:opacity-40 ${
                item.active ? 'liquid-glass-cyan' : ''
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}

      <GlassIconButton
        tone={open ? 'cyan' : 'default'}
        diameterPx={44}
        icon={triggerIcon}
        label={triggerLabel}
        aria-expanded={open}
        aria-label="Contextual Actions"
        onClick={() => setOpen((v) => !v)}
      />
    </div>
  );
}
