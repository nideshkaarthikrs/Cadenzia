"use client";

import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { callsApi } from "./api";
import { CategoryBadge } from "./CategoryBadge";
import { ComplianceList } from "./ComplianceList";
import { formatDateIST, formatIST, shortId } from "./format";
import { useCallStore } from "./store";
import type { CallEvent, DbChange } from "./types";

const GRACE_MS = 10_000;
const POLL_MS = 1_500;

/** Polls call events every 1.5 s while the call is live and for ~10 s after it ends. Shared by inspector and outcome card. */
export function useCallEvents(callId: string | null) {
  const phase = useCallStore((s) => s.phase);
  const endedAt = useRef<number | null>(null);
  useEffect(() => {
    if (phase === "ended") endedAt.current ??= Date.now();
    else endedAt.current = null;
  }, [phase]);

  return useQuery({
    queryKey: ["call-events", callId],
    queryFn: () => callsApi.getEvents(callId as string),
    enabled: !!callId,
    refetchInterval: () => {
      const p = useCallStore.getState().phase;
      if (p === "starting" || p === "active" || p === "ending") return POLL_MS;
      if (p === "ended") {
        const t = endedAt.current ?? Date.now();
        return Date.now() - t < GRACE_MS ? POLL_MS : false;
      }
      return false;
    },
  });
}

const ISO_DATETIME = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?/g;
const ISO_DATE = /\b\d{4}-\d{2}-\d{2}\b/g;

function humanizeChange(c: DbChange): string {
  const entity = c.entity_type.replace(/_/g, " ").replace(/^./, (m) => m.toUpperCase());
  const text = c.change
    .replace(ISO_DATETIME, (m) => (Number.isNaN(Date.parse(/[Zz]|[+-]\d{2}:?\d{2}$/.test(m) ? m : `${m}Z`)) ? m : `${formatIST(/[Zz]|[+-]\d{2}:?\d{2}$/.test(m) ? m : `${m}Z`)} IST`))
    .replace(ISO_DATE, (m) => (Number.isNaN(Date.parse(m)) ? m : formatDateIST(m)));
  return `${entity} ${shortId(c.entity_id)}: ${text}`;
}

function EventCard({ ev }: { ev: CallEvent }) {
  const reduce = useReducedMotion();
  return (
    <motion.li
      layout={!reduce}
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="space-y-2 rounded-lg border bg-card p-3 text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge variant="outline">#{ev.seq}</Badge>
          <span className="font-mono font-medium">{ev.tool}</span>
        </div>
        <div className="flex items-center gap-2">
          <CategoryBadge category={ev.say_category} />
          <time dateTime={ev.created_at} className="text-xs text-muted-foreground">
            {formatIST(ev.created_at, { second: "2-digit" })}
          </time>
        </div>
      </div>

      <Collapsible>
        <CollapsibleTrigger className="group flex items-center gap-1 rounded text-xs text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
          <ChevronRight className="size-3.5 transition-transform group-data-[state=open]:rotate-90" aria-hidden />
          Arguments
        </CollapsibleTrigger>
        <CollapsibleContent>
          <pre className="mt-1.5 max-h-48 overflow-auto rounded bg-muted p-2 text-xs">{JSON.stringify(ev.args, null, 2)}</pre>
        </CollapsibleContent>
      </Collapsible>

      {ev.compliance.length > 0 && <ComplianceList checks={ev.compliance} />}

      {ev.db_changes.length > 0 && (
        <ul className="space-y-0.5 border-t pt-2 text-xs">
          {ev.db_changes.map((c, i) => (
            <li key={i} className="text-muted-foreground">
              <span className="text-foreground">{humanizeChange(c)}</span>
            </li>
          ))}
        </ul>
      )}
    </motion.li>
  );
}

export function ToolInspector() {
  const callId = useCallStore((s) => s.session?.call_id ?? null);
  const events = useCallEvents(callId);
  const items = events.data?.items ?? [];
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [items.length]);

  return (
    <Card className="h-full">
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle>Tool inspector</CardTitle>
          <Badge variant="secondary">{items.length} calls</Badge>
        </div>
      </CardHeader>
      <CardContent>
        {events.isError && (
          <p role="alert" className="mb-2 text-sm text-destructive">
            Could not load tool events: {events.error.message}
          </p>
        )}
        <div ref={ref} tabIndex={0} aria-label="Tool call log" className="max-h-[44rem] min-h-72 overflow-y-auto focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none rounded-lg">
          {items.length === 0 ? (
            <p className="p-3 text-sm text-muted-foreground">
              {callId ? "Waiting for the agent's first tool call…" : "No tool calls yet. Start a call to watch the agent use verified tools."}
            </p>
          ) : (
            <ul className="space-y-2">
              <AnimatePresence initial={false}>
                {items.map((ev) => (
                  <EventCard key={ev.seq} ev={ev} />
                ))}
              </AnimatePresence>
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
