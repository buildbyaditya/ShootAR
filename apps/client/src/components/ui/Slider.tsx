interface SliderProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  valueDisplay: string;
  description?: string;
  onChange: (value: number) => void;
}

export function Slider({
  id,
  label,
  value,
  min,
  max,
  step,
  valueDisplay,
  description,
  onChange,
}: SliderProps) {
  return (
    <div className="py-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-semibold text-slate-50">
          {label}
        </label>
        <span className="rounded-md bg-slate-900/90 px-2 py-0.5 font-display text-xs font-bold tabular-nums text-cyan-300 border border-cyan-400/30">
          {valueDisplay}
        </span>
      </div>
      {description && <p className="mt-0.5 text-xs text-slate-300">{description}</p>}
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-2 h-3 w-full cursor-pointer appearance-none rounded-lg bg-slate-800 accent-cyan-400"
      />
    </div>
  );
}
