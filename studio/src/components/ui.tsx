import type { ReactNode, ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";
import { Button as ShadButton, type ButtonProps as ShadButtonProps } from "@/components/ui/button";
import { Badge as ShadBadge } from "@/components/ui/badge";
import {
  Card as ShadCard,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

type LegacyVariant = "primary" | "secondary" | "danger" | "ghost" | "default" | "outline" | "destructive";

export function Button({
  variant = "primary",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: LegacyVariant;
  size?: ShadButtonProps["size"];
}) {
  const map: Record<string, ShadButtonProps["variant"]> = {
    primary: "default",
    default: "default",
    secondary: "secondary",
    outline: "outline",
    ghost: "ghost",
    danger: "destructive",
    destructive: "destructive",
  };
  return <ShadButton variant={map[variant] || "default"} className={className} {...props} />;
}

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: "ok" | "warn" | "err" | "neutral";
  className?: string;
}) {
  const map = {
    ok: "success" as const,
    warn: "warn" as const,
    err: "danger" as const,
    neutral: "secondary" as const,
  };
  return (
    <ShadBadge variant={map[tone]} className={className}>
      {children}
    </ShadBadge>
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
    <ShadCard className={className}>
      {title && (
        <CardHeader className="pb-2">
          <CardTitle className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            {title}
          </CardTitle>
        </CardHeader>
      )}
      <CardContent className={cn(title ? "pt-1" : "p-5")}>{children}</CardContent>
    </ShadCard>
  );
}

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
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="px-4 py-14 text-center">
      <div className="text-sm font-medium">{title}</div>
      {hint && <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-baseline justify-between border-b border-border/70 py-2.5 last:border-0">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="font-mono text-sm font-semibold tabular-nums">{value}</span>
    </div>
  );
}

export function ErrorBox({ message }: { message: string }) {
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
      {message}
    </div>
  );
}
