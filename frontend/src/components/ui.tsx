// Design-system primitives. See docs/DESIGN.md.
import {
  AlertTriangle, Check, CircleDashed, HelpCircle, Loader2, PhoneMissed, Siren, WifiOff, X,
} from "lucide-react";
import {
  useCallback, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode,
} from "react";
import { ApiError } from "../api/client";
import { useI18n, type Key } from "../i18n";
import { strings } from "../i18n/strings";

/* ---------- buttons and form controls ---------- */

const buttonVariants = {
  primary: "bg-brand text-white hover:bg-brand-hover",
  secondary: "border border-line-strong bg-surface text-ink hover:bg-sunken",
  quiet: "text-brand hover:bg-brand-soft",
  danger: "bg-danger text-white hover:brightness-90",
  stage: "bg-white/10 text-white hover:bg-white/20",
};
const buttonSizes = {
  sm: "min-h-9 px-3 text-sm gap-1.5",
  md: "min-h-11 px-4 text-base gap-2",
  lg: "min-h-14 px-6 py-2 text-lg gap-2.5",
};

export const buttonClass = (variant: keyof typeof buttonVariants = "primary",
  size: keyof typeof buttonSizes = "md") =>
  `inline-flex items-center justify-center rounded-md text-center font-semibold [&>svg]:shrink-0 transition duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 ${buttonVariants[variant]} ${buttonSizes[size]}`;

export function Button({ variant, size, className = "", icon, children, ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: keyof typeof buttonVariants;
    size?: keyof typeof buttonSizes;
    icon?: ReactNode;
  }) {
  return (
    <button type="button" className={`${buttonClass(variant, size)} ${className}`} {...props}>
      {icon}
      {children}
    </button>
  );
}

export const inputClass =
  "min-h-11 w-full min-w-0 rounded-md border border-line-strong bg-surface px-3 text-base text-ink placeholder:text-ink-3 disabled:bg-sunken";

export function Field({ label, children, className = "" }: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block min-w-0 text-sm font-semibold text-ink-2 ${className}`}>
      <span className="mb-1 block">{label}</span>
      {children}
    </label>
  );
}

export function CheckRow({ label, checked, onChange, disabled }: {
  label: ReactNode;
  checked: boolean;
  onChange(value: boolean): void;
  disabled?: boolean;
}) {
  return (
    <label className={`flex min-h-11 items-center gap-3 text-base ${disabled ? "text-ink-3" : ""}`}>
      <input type="checkbox" className="size-5 shrink-0 accent-brand" checked={checked} disabled={disabled}
        onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function Segmented<T extends string>({ label, value, options, onChange, tone = "light" }: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode; name?: string }[];
  onChange(value: T): void;
  tone?: "light" | "dark";
}) {
  const dark = tone === "dark";
  return (
    <div role="group" aria-label={label} className={`flex gap-1 rounded-md p-1 ${dark ? "bg-white/10" : "bg-sunken"}`}>
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button key={option.value} type="button" aria-pressed={on} aria-label={option.name}
            onClick={() => onChange(option.value)}
            className={`min-h-9 min-w-10 flex-1 rounded-sm px-3 text-sm font-semibold transition ${
              on ? "bg-surface text-ink shadow-raised" : dark ? "text-white/80 hover:text-white" : "text-ink-2 hover:text-ink"}`}>
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- layout ---------- */

export function PageHeader({ title, subtitle, actions }: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-ink-2">{subtitle}</p>}
      </div>
      {actions}
    </header>
  );
}

/** A titled block. Whitespace separates sections; `raised` is for the few that need to stand out. */
export function Section({ title, action, children, raised = false, className = "", id }: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  raised?: boolean;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={`min-w-0 ${raised ? "rounded-lg border border-line bg-surface p-5 shadow-raised" : ""} ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          {title && <h2 className="text-lg font-bold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/* ---------- status ---------- */

export type Status =
  | "taken" | "missed" | "urgent" | "unclear" | "no_answer" | "pending" | "question";

const statusStyle: Record<Status, { className: string; Icon: typeof Check }> = {
  taken: { className: "bg-ok-soft text-ok", Icon: Check },
  missed: { className: "bg-warn-soft text-warn", Icon: X },
  urgent: { className: "bg-danger text-white", Icon: Siren },
  unclear: { className: "bg-sunken text-ink-2", Icon: HelpCircle },
  no_answer: { className: "bg-sunken text-ink-2", Icon: PhoneMissed },
  pending: { className: "border border-dashed border-line-strong text-ink-2", Icon: CircleDashed },
  question: { className: "bg-info-soft text-info", Icon: HelpCircle },
};

/** Status is always an icon and a word, never colour alone. */
export function StatusPill({ status, label, size = "md" }: {
  status: Status;
  label?: string;
  size?: "md" | "lg";
}) {
  const { t } = useI18n();
  const { className, Icon } = statusStyle[status] ?? statusStyle.pending;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full font-semibold whitespace-nowrap transition-colors duration-300 ${className} ${
      size === "lg" ? "px-4 py-1.5 text-lg" : "px-2.5 py-0.5 text-sm"}`}>
      <Icon size={size === "lg" ? 20 : 14} strokeWidth={2.5} aria-hidden />
      {label ?? t(status)}
    </span>
  );
}

export function Notice({ tone = "info", children, title }: {
  tone?: "info" | "warn" | "error" | "ok";
  title?: string;
  children?: ReactNode;
}) {
  const style = {
    info: "bg-info-soft text-info",
    warn: "bg-warn-soft text-warn",
    error: "bg-danger-soft text-danger",
    ok: "bg-ok-soft text-ok",
  }[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`animate-enter rounded-md px-4 py-3 text-sm ${style}`}>
      {title && <p className="font-bold">{title}</p>}
      {children}
    </div>
  );
}

export function VoiceDisclosure() {
  const { t } = useI18n();
  return (
    <aside className="rounded-md border border-line bg-surface px-4 py-3 text-sm text-ink-2">
      <p className="flex items-center gap-2 font-bold text-ink">
        <WifiOff size={16} aria-hidden />
        {t("voiceTitle")}
      </p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        <li>{t("voiceStt")}</li>
        <li>{t("voiceRules")}</li>
        <li>{t("voiceTts")}</li>
        <li>{t("voiceTyped")}</li>
      </ul>
    </aside>
  );
}

/* ---------- loading, empty and error states ---------- */

export function Spinner({ size = 18 }: { size?: number }) {
  return <Loader2 size={size} className="animate-spin" aria-hidden />;
}

export function Skeleton({ rows = 3, className = "" }: { rows?: number; className?: string }) {
  const { t } = useI18n();
  return (
    <div role="status" className={`space-y-3 ${className}`}>
      <span className="sr-only">{t("loading")}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-12 animate-pulse rounded-md bg-sunken" />
      ))}
    </div>
  );
}

export function EmptyState({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-line-strong p-5 text-ink-2">
      <p>{children}</p>
      {action}
    </div>
  );
}

export function errorText(t: (key: Key) => string, error: unknown): string {
  if (error instanceof ApiError) {
    const key = `error_${error.code}`;
    if (key in strings) return t(key as Key);
  }
  return (error as Error).message;
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry(): void }) {
  const { t } = useI18n();
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg bg-danger-soft p-5 text-danger">
      <AlertTriangle size={22} aria-hidden />
      <p className="min-w-0 flex-1">{errorText(t, error)}</p>
      <Button variant="secondary" size="sm" onClick={onRetry}>{t("retry")}</Button>
    </div>
  );
}

/* ---------- data loading ---------- */

/** Loads data, optionally polling. Requests never overlap. */
export function useLoad<T>(load: () => Promise<T>, intervalMs?: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const loader = useRef(load);
  loader.current = load;
  const refresh = useCallback(async () => {
    try {
      setData(await loader.current());
      setError(null);
    } catch (reason) {
      setError(reason as Error);
    }
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const run = async () => {
      await refresh();
      if (intervalMs && !stopped) timer = setTimeout(run, intervalMs);
    };
    run();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [refresh, intervalMs]);

  return { data, error, refresh };
}

/* ---------- dates, shown in India Standard Time ---------- */

export const dateTime = (iso: string, locale: string) =>
  new Date(iso).toLocaleString(locale, {
    timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
  });

/** For plain YYYY-MM-DD values. */
export const dayLabel = (date: string, locale: string,
  options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString(locale, { timeZone: "UTC", ...options });
