"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Mic, Phone, PhoneOff } from "lucide-react";
import { api } from "@/lib/api";
import { keys } from "@/lib/query-keys";
import { money, date } from "@/lib/format";
import {
  ActionBadge,
  EmptyState,
  ErrorState,
  LanguageBadge,
  LoadingState,
  PageHeader,
  PauseBadge,
  StatusBadge,
  Timeline,
} from "@/components/dashboard/primitives";
import { DueDrawer } from "@/components/dashboard/due-drawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/tables/pagination";

function VoicePreview() {
  const search = useSearchParams();
  const selectedId = search.get("due_id") ?? "";
  const [action, setAction] = useState("AI_VOICE_CALL");
  const [page, setPage] = useState(1);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const filters = { action, page, page_size: 12 };
  const calls = useQuery({
    queryKey: keys.dues(filters),
    queryFn: ({ signal }) => api.dues(filters, signal),
    staleTime: 15000,
    refetchOnWindowFocus: false,
  });
  const selected = useQuery({
    queryKey: keys.due(selectedId),
    queryFn: ({ signal }) => api.due(selectedId, signal),
    enabled: Boolean(selectedId),
  });
  const due = selected.data?.due;
  const callEvents = selected.data?.timeline.filter((item) => item.kind === "call") ?? [];

  return (
    <>
      <PageHeader
        title="Voice console"
        description="Prepare collection calls and review the payment context before outreach."
        actions={
          <Button asChild variant="outline">
            <Link href="/receivables">Fee ledger <ArrowRight /></Link>
          </Button>
        }
      />
      <div className="voice-notice">
        <PhoneOff size={19} className="shrink-0" />
        <div>
          <strong>Voice agent connection pending</strong>
          <p className="muted text-xs mt-1">View recommended calls and account details from the workspace. Live calling will be available when the Voice AI integration is connected.</p>
        </div>
        <Badge className="badge-amber shrink-0">Connection pending</Badge>
      </div>
      <div className="tabs mt-6" role="tablist" aria-label="Voice outreach">
        <button
          role="tab"
          aria-selected={action === "AI_VOICE_CALL"}
          className={"tab" + (action === "AI_VOICE_CALL" ? " active" : "")}
          onClick={() => { setAction("AI_VOICE_CALL"); setPage(1); }}
        >
          <Mic size={16} /> Recommended calls
        </button>
        <button
          role="tab"
          aria-selected={action === "SCHEDULED_CALLBACK"}
          className={"tab" + (action === "SCHEDULED_CALLBACK" ? " active" : "")}
          onClick={() => { setAction("SCHEDULED_CALLBACK"); setPage(1); }}
        >
          <Phone size={16} /> Callbacks
        </button>
      </div>
      <div className="queue-grid">
        <section className="ledger-panel self-start">
          <div className="panel-head">
            <h2>{action === "AI_VOICE_CALL" ? "Recommended calls" : "Scheduled callbacks"}</h2>
            {calls.data && <span className="muted text-sm">{calls.data.total}</span>}
          </div>
          {calls.isPending ? <LoadingState /> : calls.isError ? (
            <ErrorState error={calls.error} retry={() => calls.refetch()} />
          ) : calls.data.items.length ? (
            <>
              {calls.data.items.map((d) => (
                <Link
                  key={d.id}
                  href={"/voice-preview?due_id=" + encodeURIComponent(d.id)}
                  className={"queue-item" + (selectedId === d.id ? " selected" : "")}
                  aria-current={selectedId === d.id ? "true" : undefined}
                  scroll={false}
                >
                  <span className="flex justify-between gap-2">
                    <strong>{d.learner_name}</strong>
                    <LanguageBadge language={d.preferred_language} />
                  </span>
                  <span className="muted text-xs">{d.guardian_name}</span>
                  <span className="flex justify-between gap-2 text-sm">
                    {money(Math.max(0, d.amount_paise - d.paid_paise))}
                    <span className="muted">{d.days_overdue}d overdue</span>
                  </span>
                </Link>
              ))}
              <Pagination page={page} size={12} total={calls.data.total} onPage={setPage} />
            </>
          ) : (
            <EmptyState title="No calls in this queue" description="Run the channel router to refresh recommended outreach." />
          )}
        </section>
        <section key={selectedId} className="panel review-detail p-5 space-y-5">
          {!selectedId ? (
            <EmptyState title="Select an account" description="Choose a recommended call or open Voice console from the fee ledger." />
          ) : selected.isPending ? (
            <LoadingState />
          ) : selected.isError ? (
            <ErrorState error={selected.error} retry={() => selected.refetch()} />
          ) : due && (
            <>
              <div className="flex flex-wrap justify-between items-start gap-3">
                <div>
                  <p className="muted text-xs">{due.program_name}</p>
                  <h2 className="text-2xl font-medium mt-1">{due.learner_name}</h2>
                  <p className="muted text-sm">{due.guardian_name} · {due.guardian_phone_masked}</p>
                </div>
                <StatusBadge status={due.status} />
              </div>
              <div className="grid grid-cols-2 gap-4 border-y py-4">
                <div><p className="muted text-xs">Outstanding</p><strong className="text-2xl tracking-tight">{money(Math.max(0, due.amount_paise - due.paid_paise))}</strong></div>
                <div><p className="muted text-xs">Due date</p><strong>{date(due.due_date)}</strong><p className="muted text-xs">{due.instalment_label}</p></div>
              </div>
              <div className="flex flex-wrap items-start gap-3">
                <ActionBadge action={due.recommended_action} rationale={due.rationale} />
                <PauseBadge paused={due.reminders_paused} reason={due.pause_reason} until={due.pause_until} />
                <LanguageBadge language={due.preferred_language} />
              </div>
              <div>
                <h3 className="font-semibold">Routing decision</h3>
                <p className="muted text-sm mt-1">{due.rationale}</p>
              </div>
              <Button variant="outline" onClick={() => setHistoryId(due.id)}>View due history <ArrowRight /></Button>
              <div className="border-t pt-4">
                <h3 className="font-semibold mb-3">Call history</h3>
                {callEvents.length ? <Timeline items={callEvents} /> : <p className="muted text-sm">No call events recorded for this account.</p>}
              </div>
            </>
          )}
        </section>
      </div>
      <DueDrawer id={historyId} onClose={() => setHistoryId(null)} />
    </>
  );
}

export default function VoicePreviewPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <VoicePreview />
    </Suspense>
  );
}
