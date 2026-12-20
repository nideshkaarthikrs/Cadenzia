"use client";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { keys } from "@/lib/query-keys";
import { money, date, label } from "@/lib/format";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  ActionBadge,
  ErrorState,
  JsonViewer,
  LanguageBadge,
  LoadingState,
  PauseBadge,
  StatusBadge,
  Timeline,
} from "./primitives";
import { Badge } from "@/components/ui/badge";
export function DueDrawer({
  id,
  onClose,
}: {
  id: string | null;
  onClose: () => void;
}) {
  const query = useQuery({
    queryKey: keys.due(id || ""),
    queryFn: ({ signal }) => api.due(id!, signal),
    enabled: !!id,
  });
  const d = query.data?.due;
  return (
    <Sheet
      open={!!id}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent>
        <div className="modal-header">
          <SheetTitle>Due history</SheetTitle>
          <SheetDescription>
            Account summary, records and verification timeline.
          </SheetDescription>
        </div>
        {query.isPending ? (
          <LoadingState />
        ) : query.isError ? (
          <ErrorState error={query.error} retry={() => query.refetch()} />
        ) : (
          d && (
            <div className="space-y-6">
              <div className="panel p-5">
                <div className="flex justify-between items-start gap-3">
                  <div>
                    <h3 className="text-xl font-semibold tracking-tight">
                      {d.learner_name}
                    </h3>
                    <p className="muted text-xs mt-1">
                      {d.program_name} · {d.instalment_label}
                    </p>
                  </div>
                  <StatusBadge status={d.status} />
                </div>
                <p className="text-xs muted mt-5">Outstanding balance</p>
                <strong className="text-3xl tracking-tight">
                  {money(Math.max(0, d.amount_paise - d.paid_paise))}
                </strong>
                <div className="grid grid-cols-2 gap-4 border-t mt-4 pt-4 text-sm">
                  <div>
                    <p className="muted text-xs">Due amount</p>
                    {money(d.amount_paise)}
                  </div>
                  <div>
                    <p className="muted text-xs">Verified paid</p>
                    {money(d.paid_paise)}
                  </div>
                  <div>
                    <p className="muted text-xs">Guardian</p>
                    {d.guardian_name}
                    <p className="muted text-xs">
                      {d.guardian_phone_masked}{" "}
                      <LanguageBadge language={d.preferred_language} />
                    </p>
                  </div>
                  <div>
                    <p className="muted text-xs">Due date</p>
                    {date(d.due_date)}
                  </div>
                </div>
              </div>
              <div className="flex gap-3 flex-wrap items-start">
                <ActionBadge
                  action={d.recommended_action}
                  rationale={d.rationale}
                />
                <PauseBadge
                  paused={d.reminders_paused}
                  reason={d.pause_reason}
                  until={d.pause_until}
                />
                {d.flags.map((f) => (
                  <Badge key={f}>{label(f)}</Badge>
                ))}
              </div>
              <section>
                <h3 className="font-semibold mb-3">Learner records</h3>
                {query.data!.learner_records.length ? (
                  query.data!.learner_records.map((r, i) => (
                    <div className="mb-2" key={i}>
                      <JsonViewer value={r} />
                    </div>
                  ))
                ) : (
                  <p className="text-sm muted">No additional records.</p>
                )}
              </section>
              <section>
                <h3 className="font-semibold mb-4">Activity timeline</h3>
                <Timeline items={query.data!.timeline} />
              </section>
            </div>
          )
        )}
      </SheetContent>
    </Sheet>
  );
}
