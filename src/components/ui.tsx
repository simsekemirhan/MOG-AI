import type { ReactNode } from "react";
import { cn } from "@/utils/cn";

export function MogMark({ className, size = 28 }: { className?: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      className={cn("shrink-0", className)}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="mogCore" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(20 20) rotate(90) scale(15)">
          <stop stopColor="#ff8a95" />
          <stop offset="0.42" stopColor="#ff3149" />
          <stop offset="1" stopColor="#7a0717" />
        </radialGradient>
        <linearGradient id="mogRim" x1="6" y1="5" x2="34" y2="35" gradientUnits="userSpaceOnUse">
          <stop stopColor="#ff6272" stopOpacity="0.85" />
          <stop offset="1" stopColor="#ff3149" stopOpacity="0.15" />
        </linearGradient>
      </defs>
      <rect x="0.6" y="0.6" width="38.8" height="38.8" rx="11" fill="#0d0d12" stroke="url(#mogRim)" strokeWidth="1.2" />
      <circle cx="20" cy="20" r="3.1" fill="url(#mogCore)" />
      <ellipse cx="20" cy="20" rx="11.4" ry="5.1" transform="rotate(-28 20 20)" stroke="#ff4058" strokeOpacity="0.75" strokeWidth="1.1" />
      <ellipse cx="20" cy="20" rx="10.1" ry="4.2" transform="rotate(52 20 20)" stroke="#ff8a95" strokeOpacity="0.34" strokeWidth="0.9" />
      <circle cx="28.6" cy="14.3" r="1.45" fill="#ffd5d9" />
      <path d="M9 28.5C12.2 31 16 32.3 20 32.3" stroke="#ff3149" strokeOpacity="0.32" strokeWidth="1" strokeLinecap="round" />
      <path d="M31 11.5C28.2 9.2 24.6 8 20.7 8" stroke="#ff3149" strokeOpacity="0.22" strokeWidth="1" strokeLinecap="round" />
    </svg>
  );
}

export function StatusDot({
  tone = "online",
  pulse = false,
  className,
}: {
  tone?: "online" | "warn" | "off" | "active";
  pulse?: boolean;
  className?: string;
}) {
  const colors = {
    online: "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]",
    active: "bg-mog-500 shadow-[0_0_9px_rgba(255,49,73,0.9)]",
    warn: "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.55)]",
    off: "bg-zinc-600",
  } as const;
  return (
    <span className={cn("inline-block h-1.5 w-1.5 shrink-0 rounded-full", colors[tone], pulse && "animate-blink", className)} />
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <input
      type="checkbox"
      className="mog-switch"
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
      aria-label={label}
      disabled={disabled}
    />
  );
}

export function TinyBars({ active, bars = 7 }: { active: boolean; bars?: number }) {
  return (
    <span className="flex h-4 items-center gap-[2.5px]" aria-hidden="true">
      {Array.from({ length: bars }).map((_, index) => (
        <span
          key={index}
          className={cn(
            "w-[2px] rounded-full transition-colors",
            active ? "equ-bar bg-mog-400" : "bg-white/20"
          )}
          style={{
            height: `${5 + ((index * 7) % 11)}px`,
            animationDelay: active ? `${index * 95}ms` : undefined,
            animationDuration: active ? `${780 + (index % 3) * 140}ms` : undefined,
          }}
        />
      ))}
    </span>
  );
}

export function Field({
  label,
  hint,
  children,
  htmlFor,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={htmlFor} className="text-[11.5px] font-medium text-zinc-300">
          {label}
        </label>
        {hint ? <span className="text-right font-mono-ui text-[8.5px] uppercase tracking-[0.1em] text-zinc-600">{hint}</span> : null}
      </div>
      {children}
    </div>
  );
}

export const inputClass =
  "w-full rounded-lg border border-white/[0.08] bg-ink-900/90 px-3 py-2 text-[12px] text-zinc-100 outline-none transition placeholder:text-zinc-600 focus:border-mog-500/45 focus:ring-2 focus:ring-mog-500/10";

export function SectionHeading({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <h3 className="font-mono-ui text-[9px] font-medium uppercase tracking-[0.18em] text-zinc-500">{title}</h3>
        {hint ? <p className="mt-1.5 text-[10.5px] leading-relaxed text-zinc-600">{hint}</p> : null}
      </div>
      {action}
    </div>
  );
}
