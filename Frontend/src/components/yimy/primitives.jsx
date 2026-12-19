import React from "react";
import { cn } from "@/lib/utils";
import { initials } from "@/lib/yimy/format";
import { FlaskConical } from "lucide-react";

const PILL_TONES = {
  green: "bg-emerald-50 text-emerald-800 border-emerald-200",
  teal: "bg-teal-50 text-teal-800 border-teal-200",
  amber: "bg-amber-50 text-amber-900 border-amber-200",
  rose: "bg-rose-50 text-rose-800 border-rose-200",
  indigo: "bg-indigo-50 text-indigo-800 border-indigo-200",
  sky: "bg-sky-50 text-sky-800 border-sky-200",
  neutral: "bg-secondary text-secondary-foreground border-border",
  outline: "bg-transparent text-muted-foreground border-border",
};

const DOT_TONES = {
  green: "bg-emerald-500",
  teal: "bg-teal-600",
  amber: "bg-amber-500",
  rose: "bg-rose-500",
  indigo: "bg-indigo-500",
  sky: "bg-sky-500",
  neutral: "bg-slate-400",
  outline: "bg-slate-300",
};

export function StatusPill({ tone = "neutral", children, dot = true, className }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-none",
        PILL_TONES[tone] || PILL_TONES.neutral,
        className
      )}
    >
      {dot && <span className={cn("h-1.5 w-1.5 rounded-full", DOT_TONES[tone] || DOT_TONES.neutral)} aria-hidden="true" />}
      {children}
    </span>
  );
}

export function DemoBadge({ children = "Demo", className }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border border-dashed border-amber-300 bg-amber-50/70 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-900",
        className
      )}
      title="Simulated in this prototype. No live message, API call or AI request is made."
    >
      <FlaskConical className="h-3 w-3" aria-hidden="true" />
      {children}
    </span>
  );
}

export function Avatar({ name, size = "md", className }) {
  const sizes = { sm: "h-7 w-7 text-[10px]", md: "h-9 w-9 text-xs", lg: "h-11 w-11 text-sm" };
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full bg-secondary font-semibold text-secondary-foreground ring-1 ring-inset ring-border",
        sizes[size],
        className
      )}
      aria-hidden="true"
    >
      {initials(name) || "?"}
    </span>
  );
}

export function PageHeader({ eyebrow, title, description, actions, meta }) {
  return (
    <header className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
      <div className="min-w-0">
        {eyebrow && <p className="yc-label mb-2">{eyebrow}</p>}
        <h1 className="text-[26px] leading-tight text-foreground md:text-[32px]">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{description}</p>}
        {meta && <div className="mt-3 flex flex-wrap items-center gap-2">{meta}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function SectionCard({ title, description, actions, children, className, bodyClassName, icon: Icon }) {
  return (
    <section className={cn("yc-card overflow-hidden", className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3.5 md:px-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {Icon && <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
              <h2 className="text-sm font-semibold tracking-tight text-foreground">{title}</h2>
            </div>
            {description && <p className="mt-1 text-xs text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cn("px-4 py-4 md:px-5", bodyClassName)}>{children}</div>
    </section>
  );
}

export function EmptyState({ icon: Icon, title, description, action, className }) {
  return (
    <div className={cn("flex flex-col items-center rounded-xl border border-dashed border-border px-6 py-10 text-center", className)}>
      {Icon && (
        <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-secondary text-muted-foreground">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
      )}
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Meta({ label, children, className }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-3 py-1.5 text-xs", className)}>
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium text-foreground">{children}</span>
    </div>
  );
}

export function Stat({ label, value, hint }) {
  return (
    <div className="rounded-xl border border-border bg-card px-3.5 py-3">
      <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-xl font-semibold text-foreground">{value}</p>
      {hint && <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function Note({ tone = "neutral", children, className }) {
  const tones = {
    neutral: "border-border bg-secondary/60 text-muted-foreground",
    amber: "border-amber-200 bg-amber-50 text-amber-900",
    rose: "border-rose-200 bg-rose-50 text-rose-900",
    green: "border-emerald-200 bg-emerald-50 text-emerald-900",
    purple: "border-purple-200 bg-purple-50 text-purple-900",
  };
  return (
    <p className={cn("rounded-lg border px-2.5 py-2 text-[10.5px] leading-snug", tones[tone], className)}>
      {children}
    </p>
  );
}

export function InlineError({ children }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
      {children}
    </p>
  );
}