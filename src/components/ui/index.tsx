import clsx from "clsx";
import { LoaderCircle } from "lucide-react";
import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";

const buttonStyles = {
  primary: "accent-fill text-white font-semibold shadow-[0_8px_30px_-8px_rgb(90_80_250/0.7)] hover:brightness-115",
  secondary: "border border-line bg-raised/60 text-ink hover:border-violet/60 hover:bg-raised",
  ghost: "text-soft hover:bg-raised/70 hover:text-ink",
  danger: "border border-bad/40 text-bad hover:bg-bad/10",
};
const sizes = { sm: "h-9 px-3 text-sm", md: "h-11 px-4 text-[15px]", lg: "h-13 px-6 text-base", icon: "size-9 justify-center" };

interface Look {
  variant?: keyof typeof buttonStyles;
  size?: keyof typeof sizes;
}
export const buttonClass = ({ variant = "secondary", size = "md" }: Look = {}, extra?: string) =>
  clsx(
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-[10px] whitespace-nowrap transition duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45",
    buttonStyles[variant], sizes[size], extra,
  );

export function Button({ variant, size, busy, children, className, disabled, type = "button", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & Look & { busy?: boolean }) {
  return (
    <button type={type} className={buttonClass({ variant, size }, className)} disabled={disabled || busy} {...rest}>
      {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function ButtonLink({ variant, size, className, ...rest }: ComponentProps<typeof Link> & Look) {
  return <Link className={buttonClass({ variant, size }, className as string)} {...rest} />;
}

export function Field({ label, hint, error, children, htmlFor, aside }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; htmlFor?: string; aside?: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={htmlFor} className="text-sm font-medium text-ink">{label}</label>
        {aside && <span className="text-sm text-faint tabular-nums">{aside}</span>}
      </div>
      {children}
      {error ? <p role="alert" className="mt-1.5 text-sm text-bad">{error}</p> : hint ? <p className="mt-1.5 text-sm text-faint">{hint}</p> : null}
    </div>
  );
}

const tones = {
  neutral: "bg-raised text-soft",
  violet: "bg-violet/15 text-[#c3a8ff]",
  blue: "bg-blue/15 text-[#8fb8ff]",
  good: "bg-good/12 text-good",
  warn: "bg-warn/12 text-warn",
  bad: "bg-bad/12 text-bad",
};
export type Tone = keyof typeof tones;
export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={clsx("inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[13px] font-medium whitespace-nowrap", tones[tone])}>{children}</span>;
}

export function Panel({ className, children, ...rest }: ComponentProps<"section">) {
  return <section className={clsx("glass rounded-2xl p-5", className)} {...rest}>{children}</section>;
}

export function PageHeader({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-3xl leading-tight font-bold">{title}</h1>
        {children && <p className="mt-1.5 max-w-[62ch] text-soft">{children}</p>}
      </div>
      {action}
    </header>
  );
}

export function Empty({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid place-items-center rounded-2xl border border-dashed border-line px-6 py-14 text-center">
      {icon && <div className="mb-3 text-violet">{icon}</div>}
      <h3 className="text-lg font-semibold">{title}</h3>
      {children && <p className="mt-1.5 max-w-[46ch] text-soft">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Notice({ tone = "blue", children }: { tone?: "blue" | "warn" | "bad" | "good"; children: ReactNode }) {
  const look = { blue: "border-blue/35 bg-blue/8", warn: "border-warn/35 bg-warn/8", bad: "border-bad/35 bg-bad/8", good: "border-good/35 bg-good/8" }[tone];
  return <div role={tone === "bad" ? "alert" : "status"} className={clsx("rounded-xl border px-4 py-3 text-[15px] text-ink", look)}>{children}</div>;
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={clsx("inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon.svg" alt="" width={28} height={28} />
      Aividify
    </span>
  );
}
