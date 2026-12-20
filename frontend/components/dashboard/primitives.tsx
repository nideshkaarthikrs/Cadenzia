"use client";
import { useEffect, useState, type ReactNode } from "react";
import { animate, useReducedMotion } from "motion/react";
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  FileCheck2,
  FileText,
  Inbox,
  Info,
  MessageSquare,
  Phone,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { money, label, number, relativeTime, exactTime } from "@/lib/format";
import type {
  ChannelAction,
  DueStatus,
  Language,
  PauseReason,
  TimelineItem,
} from "@/types/api";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { Badge } from "@/components/ui/badge";
export function Money({ paise }: { paise: number }) {
  return <span>{money(paise)}</span>;
}
export function KpiCard({
  title,
  value,
  currency,
  description,
  icon,
  delta,
  tooltip,
}: {
  title: string;
  value: number;
  currency?: boolean;
  description?: ReactNode;
  icon?: ReactNode;
  delta?: string;
  tooltip?: string;
}) {
  const reduced = useReducedMotion();
  const [current, setCurrent] = useState(value);
  useEffect(() => {
    if (reduced) return;
    const control = animate(0, value, {
      duration: 0.55,
      ease: "easeOut",
      onUpdate: setCurrent,
    });
    return () => control.stop();
  }, [value, reduced]);
  return (
    <article className="panel kpi-card">
      <div className="kpi-title">
        <span>{title}</span>
        {tooltip ? (
          <Tooltip content={tooltip}>
            <button aria-label={title + " assumptions"}>
              <Info size={14} />
            </button>
          </Tooltip>
        ) : (
          icon
        )}
      </div>
      <p className="kpi-value">
        {currency
          ? money(Math.round(reduced ? value : current))
          : number(reduced ? value : current)}
      </p>
      <div className="flex items-center gap-2 flex-wrap text-[11px] text-muted-foreground">
        {delta && (
          <span className="inline-flex items-center gap-0.5 font-semibold text-primary">
            <ArrowUpRight size={12} />
            {delta}
          </span>
        )}
        {description}
      </div>
    </article>
  );
}
export function StatusBadge({ status }: { status: DueStatus }) {
  return (
    <Badge
      className={
        status === "paid"
          ? "badge-green"
          : status === "disputed"
            ? "badge-rose"
            : status === "partially_paid"
              ? "badge-blue"
              : ""
      }
    >
      {label(status)}
    </Badge>
  );
}
const actions: Record<ChannelAction, { title: string; color: string }> = {
  SUPPRESS_VERIFIED: { title: "Suppress verified", color: "badge-green" },
  LOW_COST_REMINDER: { title: "Low-cost reminder", color: "badge-blue" },
  AI_VOICE_CALL: { title: "AI voice call", color: "badge-blue" },
  SCHEDULED_CALLBACK: { title: "Scheduled callback", color: "badge-blue" },
  HUMAN_ESCALATION: { title: "Human escalation", color: "badge-rose" },
  WAIT: { title: "Wait", color: "badge-amber" },
};
export function ActionBadge({
  action,
  rationale,
}: {
  action: ChannelAction;
  rationale?: string;
}) {
  const config = actions[action] || { title: label(action), color: "" };
  const badge = <Badge className={config.color}>{config.title}</Badge>;
  return rationale ? (
    <Tooltip content={rationale}>
      <button
        type="button"
        className="inline-flex"
        aria-label={config.title + ": " + rationale}
      >
        {badge}
      </button>
    </Tooltip>
  ) : (
    badge
  );
}
export function PauseBadge({
  paused,
  reason,
  until,
}: {
  paused: boolean;
  reason?: PauseReason | null;
  until?: string | null;
}) {
  return (
    <span className="inline-grid gap-1">
      <Badge className={paused ? "badge-amber" : ""}>
        {paused ? (
          <Clock3 size={11} />
        ) : (
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
        )}
        {paused ? "Paused" : "Active"}
      </Badge>
      {paused && reason && (
        <small className="muted text-[11px]">{label(reason)}</small>
      )}
      {paused && until && (
        <small className="muted text-[10px]" title={exactTime(until)}>
          Until {exactTime(until)}
        </small>
      )}
    </span>
  );
}
export function LanguageBadge({ language }: { language: Language }) {
  return (
    <Badge>{{ en: "EN", ta: "TA", hi: "HI" }[language] || language}</Badge>
  );
}
export function Time({ value }: { value: string | null }) {
  return (
    <span title={value ? exactTime(value) : undefined}>
      {relativeTime(value)}
    </span>
  );
}
export function EmptyState({
  title = "Nothing to review",
  description = "New records will appear here.",
  action,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="state">
      <div>
        <Inbox size={28} className="mx-auto mb-3 text-muted-foreground" />
        <h3 className="font-semibold">{title}</h3>
        <p className="muted text-sm mt-1">{description}</p>
        {action && <div className="mt-4">{action}</div>}
      </div>
    </div>
  );
}
export function ErrorState({
  error,
  retry,
}: {
  error: Error | null;
  retry: () => void;
}) {
  return (
    <div className="state">
      <div>
        <AlertCircle className="mx-auto mb-3 text-destructive" />
        <h3 className="font-semibold">Unable to load data</h3>
        <p className="muted mt-1">{error?.message || "Try again."}</p>
        <Button variant="outline" className="mt-4" onClick={retry}>
          Try again
        </Button>
      </div>
    </div>
  );
}
export function LoadingState({ rows = 4 }: { rows?: number }) {
  return (
    <div aria-label="Loading" role="status" className="space-y-3 p-5">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton h-10" />
      ))}
    </div>
  );
}
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}
export function JsonViewer({ value }: { value: unknown }) {
  return (
    <details className="rounded-md border bg-muted p-3 text-xs">
      <summary className="font-medium">View details</summary>
      <pre className="mt-2 whitespace-pre-wrap break-all font-mono">
        {JSON.stringify(value, null, 2)}
      </pre>
    </details>
  );
}
const timelineIcons = {
  decision: ShieldCheck,
  message: MessageSquare,
  call: Phone,
  claim: FileCheck2,
  payment: Wallet,
  ptp: Clock3,
  escalation: AlertCircle,
  pause: Clock3,
  audit: FileText,
};
export function Timeline({ items }: { items: TimelineItem[] }) {
  return items.length ? (
    <ol className="space-y-4">
      {items.map((item) => {
        const Icon = timelineIcons[item.kind] || CheckCircle2;
        return (
          <li className="flex gap-3" key={item.id}>
            <span className="icon-tile">
              <Icon size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap gap-2 items-baseline">
                <strong className="text-sm">{item.title}</strong>
                <Badge>{label(item.actor_type)}</Badge>
              </div>
              <p className="text-xs muted mt-1">{item.detail}</p>
              <small className="muted">
                <Time value={item.created_at} />
              </small>
            </div>
          </li>
        );
      })}
    </ol>
  ) : (
    <EmptyState title="No timeline events" />
  );
}
