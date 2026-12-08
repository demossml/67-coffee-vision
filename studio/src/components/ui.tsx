import { cn } from "@/lib/cn";
import type { ReactNode } from "react";

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-5">
      <div>
        <h1 className="text-xl md:text-2xl font-semibold text-ink tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-ink-muted mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({
  children,
  className,
  title,
}: {
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <section className={cn("bg-white rounded-xl border border-black/5 shadow-sm", className)}>
      {title && (
        <header className="px-4 py-3 border-b border-black/5 text-xs font-semibold uppercase tracking-wider text-brand-dark">
          {title}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Button({
  children,
  variant = "primary",
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger" | "ghost";
}) {
  const styles = {
    primary: "bg-brand text-white hover:bg-brand-dark border-transparent",
    secondary: "bg-white text-brand border-brand hover:bg-brand-light",
    danger: "bg-white text-red-700 border-red-300 hover:bg-red-50",
    ghost: "bg-transparent text-ink-muted border-transparent hover:bg-surface-muted",
  }[variant];
  return (
    <button
      type="button"
      className={cn(
        "inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-md border transition-colors disabled:opacity-50",
        styles,
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "ok" | "warn" | "err" | "neutral";
}) {
  const c = {
    ok: "bg-emerald-50 text-emerald-800",
    warn: "bg-amber-50 text-amber-800",
    err: "bg-red-50 text-red-800",
    neutral: "bg-surface-muted text-ink-muted",
  }[tone];
  return (
    <span className={cn("inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold", c)}>
      {children}
    </span>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="text-center py-12 px-4">
      <div className="text-sm font-medium text-ink">{title}</div>
      {hint && <p className="text-sm text-ink-muted mt-2 max-w-md mx-auto">{hint}</p>}
    </div>
  );
}

export function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex justify-between items-baseline py-2 border-b border-black/5 last:border-0">
      <span className="text-sm text-ink-muted">{label}</span>
      <span className="text-sm font-semibold tabular-nums text-ink">{value}</span>
    </div>
  );
}

export function ErrorBox({ message }: { message: string }) {
  return (
    <div className="rounded-md border border-red-200 bg-red-50 text-red-800 text-sm px-3 py-2">
      {message}
    </div>
  );
}
