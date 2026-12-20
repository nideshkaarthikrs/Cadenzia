"use client";

import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CategoryBadge } from "./CategoryBadge";
import { useCallEvents } from "./ToolInspector";
import { useCallStore } from "./store";
import { cn } from "@/lib/utils";

/** Route builders in one place so they are easy to change. */
export const ROUTES = {
  dueDrawer: (dueId: string) => `/receivables?due_id=${dueId}`,
  queue: "/queue",
} as const;

export function OutcomeCard() {
  const phase = useCallStore((s) => s.phase);
  const outcome = useCallStore((s) => s.outcomeCode);
  const dueId = useCallStore((s) => s.dueId);
  const callId = useCallStore((s) => s.session?.call_id ?? null);
  const events = useCallEvents(callId);
  if (phase !== "ended") return null;

  const items = events.data?.items ?? [];
  const lastCategory = [...items].reverse().find((e) => e.say_category)?.say_category ?? null;
  const dbChanges = items.reduce((n, e) => n + e.db_changes.length, 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Call outcome</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <dl className="grid gap-3 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-muted-foreground">Outcome</dt>
            <dd className="font-mono font-medium">{outcome ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Last result</dt>
            <dd>{lastCategory ? <CategoryBadge category={lastCategory} /> : "—"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Tool calls</dt>
            <dd className="font-medium tabular-nums">{items.length}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Database changes</dt>
            <dd className="font-medium tabular-nums">{dbChanges}</dd>
          </div>
        </dl>
        <div className="flex flex-wrap gap-2">
          {dueId && (
            <Link href={ROUTES.dueDrawer(dueId)} className={cn(buttonVariants({ variant: "outline" }))}>
              Open due
            </Link>
          )}
          <Link href={ROUTES.queue} className={cn(buttonVariants({ variant: "outline" }))}>
            Review queue
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
