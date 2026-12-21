interface ToggleProps {
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

export function Toggle({ id, label, description, checked, onChange }: ToggleProps) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <label htmlFor={id} className="cursor-pointer select-none">
        <div className="text-sm font-semibold text-slate-50">{label}</div>
        {description && <div className="mt-0.5 text-xs text-slate-300">{description}</div>}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full border-2 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 ${
          checked
            ? 'border-cyan-200 bg-cyan-400'
            : 'border-slate-500 bg-slate-800'
        }`}
      >
        <span
          className={`inline-block h-6 w-6 transform rounded-full bg-slate-950 shadow transition ${
            checked ? 'translate-x-6' : 'translate-x-0.5'
          }`}
        />
      </button>
    </div>
  );
}
