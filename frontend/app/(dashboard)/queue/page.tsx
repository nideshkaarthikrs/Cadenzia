"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  CheckCircle2,
  FileCheck2,
  ExternalLink,
  Clock3,
  AlertTriangle,
} from "lucide-react";
import { api } from "@/lib/api";
import { VOICE_CONSOLE_PATH } from "@/lib/config";
import { keys } from "@/lib/query-keys";
import { money, date, label } from "@/lib/format";
import { useAction } from "@/hooks/use-action";
import type { Claim, Escalation } from "@/types/api";
import { Button } from "@/components/ui/button";
import { InteractiveHoverButton } from "@/components/ui/interactive-hover-button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
  DialogFooter,
} from "@/components/ui/dialog";
import { DueDrawer } from "@/components/dashboard/due-drawer";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  Time,
} from "@/components/dashboard/primitives";
import { Pagination } from "@/components/tables/pagination";
type Confirm =
  | { kind: "approve" | "reject"; claim: Claim; candidate: string }
  | { kind: "resolve"; escalation: Escalation };
function ConfirmDialog({
  confirm,
  close,
}: {
  confirm: Confirm;
  close: () => void;
}) {
  const [notes, setNotes] = useState("");
  const [resume, setResume] = useState(false);
  const action = useAction(
    async () => {
      if (confirm.kind === "resolve")
        return api.resolve(confirm.escalation.id, notes, resume);
      if (confirm.kind === "approve")
        return api.approve(confirm.claim.id, confirm.candidate, notes);
      return api.reject(confirm.claim.id, notes);
    },
    confirm.kind === "approve"
      ? "Claim reconciled"
      : confirm.kind === "reject"
        ? "Claim rejected"
        : "Escalation resolved",
  );
  const title =
    confirm.kind === "approve"
      ? "Approve and reconcile"
      : confirm.kind === "reject"
        ? "Reject and resume reminders"
        : "Resolve escalation";
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o && !action.isPending) close();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {confirm.kind === "approve"
              ? "Reconcile the selected bank transaction with this fee due."
              : confirm.kind === "reject"
                ? "Reject the claim and return the due to its appropriate outreach policy."
                : "Record the resolution and choose whether collection can resume."}
          </DialogDescription>
        </DialogHeader>
        {confirm.kind === "resolve" && (
          <div className="rounded-lg border bg-muted p-4 mb-4 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="badge-rose">
                {label(confirm.escalation.reason_code)}
              </Badge>
              <Badge>
                {label(String(confirm.escalation.priority))} priority
              </Badge>
            </div>
            <p className="font-semibold">{confirm.escalation.learner_name}</p>
            <p className="text-xs muted">{confirm.escalation.guardian_name}</p>
            <p className="text-sm">{confirm.escalation.summary}</p>
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            action.mutate(undefined, { onSuccess: close });
          }}
        >
          <label className="label">
            Review notes
            <textarea
              placeholder="Add a note for the audit trail"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              required
            />
          </label>
          {confirm.kind === "resolve" && (
            <div className="mt-4 rounded-lg border p-3">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={resume}
                  onChange={(e) => setResume(e.target.checked)}
                />
                Resume reminders
              </label>
              <p className="text-xs muted mt-2">
                Enable only after confirming that collection can safely resume.
              </p>
            </div>
          )}
          {action.isError && (
            <p className="text-destructive mt-2" role="alert">
              {action.error.message}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" type="button" onClick={close}>
              Cancel
            </Button>
            {confirm.kind === "reject" ? (
              <Button variant="destructive" type="submit" disabled={action.isPending || !notes.trim()}>
                {action.isPending ? "Saving…" : title}
              </Button>
            ) : (
              <InteractiveHoverButton
                type="submit"
                disabled={action.isPending || !notes.trim()}
                text={action.isPending ? "Saving…" : title}
              />
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
function ClaimDetail({
  claim,
  view,
  confirm,
}: {
  claim: Claim;
  view: () => void;
  confirm: (c: Confirm) => void;
}) {
  const [candidate, setCandidate] = useState("");
  return (
    <section className="panel review-detail p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Badge className="badge-amber">
            <Clock3 size={12} /> Reminders paused
          </Badge>
          <h2 className="text-xl font-semibold tracking-tight mt-3">
            {claim.learner_name}
          </h2>
          <p className="muted text-sm">{claim.guardian_name}</p>
        </div>
        <Button variant="outline" size="sm" onClick={view}>
          View due <ExternalLink />
        </Button>
      </div>
      <div className="border-y py-4 grid grid-cols-2 gap-4">
        <div>
          <p className="muted text-xs">Claimed amount</p>
          <strong className="text-2xl">
            {money(claim.claimed_amount_paise)}
          </strong>
        </div>
        <div>
          <p className="muted text-xs">Confidence</p>
          <strong className="text-2xl">{claim.confidence_score}%</strong>
        </div>
        <div>
          <p className="muted text-xs">Reference</p>
          <p className="break-all">
            {claim.claimed_reference || "Not provided"}
          </p>
        </div>
        <div>
          <p className="muted text-xs">Payment date</p>
          {date(claim.claimed_date)} · {label(claim.claimed_method)}
        </div>
      </div>
      <div>
        <h3 className="font-semibold">Candidate transactions</h3>
        <p className="muted text-xs mt-1">
          Select eligible bank evidence to approve the claim.
        </p>
        {claim.candidates.length ? (
          claim.candidates.map((c) => (
            <label
              key={c.transaction_id}
              className={
                "block border rounded-lg mt-3 p-4 cursor-pointer " +
                (candidate === c.transaction_id
                  ? "border-primary bg-accent"
                  : "")
              }
            >
              <div className="flex gap-3 items-start">
                <input
                  type="radio"
                  name="candidate"
                  checked={candidate === c.transaction_id}
                  onChange={() => setCandidate(c.transaction_id)}
                />
                <div className="min-w-0 flex-1">
                  <strong className="break-all">{c.reference_id}</strong>
                  <p className="muted text-xs">
                    {c.payer_name} · {date(c.txn_date)} · {c.source}
                  </p>
                </div>
                <div className="text-right">
                  <strong>{money(c.amount_paise)}</strong>
                  <p>
                    <Badge className="badge-amber">{c.score}% match</Badge>
                  </p>
                </div>
              </div>
              <div className="mt-4 space-y-2">
                {Object.entries(c.breakdown).map(([name, score]) => (
                  <div
                    className="grid grid-cols-[75px_1fr_30px] items-center gap-2 text-xs"
                    key={name}
                  >
                    <span className="muted">{label(name)}</span>
                    <div className="bg-muted rounded-full h-2">
                      <div
                        className="bg-primary rounded-full h-full"
                        style={{
                          width: Math.min(100, Math.max(0, score)) + "%",
                        }}
                      />
                    </div>
                    <strong className="text-right">{score}</strong>
                  </div>
                ))}
              </div>
            </label>
          ))
        ) : (
          <EmptyState
            title="No matching transactions"
            description="Check bank records or reject the claim after review."
          />
        )}
      </div>
      <div className="flex gap-2 flex-wrap border-t pt-4">
        <Button
          disabled={!candidate}
          onClick={() => confirm({ kind: "approve", claim, candidate })}
        >
          <CheckCircle2 />
          Approve and reconcile
        </Button>
        <Button
          variant="outline"
          onClick={() => confirm({ kind: "reject", claim, candidate: "" })}
        >
          Reject and resume reminders
        </Button>
      </div>
    </section>
  );
}

function EscalationActions({
  escalation,
  view,
  review,
}: {
  escalation: Escalation;
  view: () => void;
  review: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" onClick={view}>
        View due
      </Button>
      {escalation.call_id && (
        <Button asChild size="sm" variant="outline">
          <Link
            prefetch={false}
            href={
              VOICE_CONSOLE_PATH + "?due_id=" +
              encodeURIComponent(escalation.due_id) +
              "&call_id=" +
              encodeURIComponent(escalation.call_id)
            }
          >
            Call history
          </Link>
        </Button>
      )}
      <Button size="sm" onClick={review}>
        Review case
      </Button>
    </div>
  );
}

function EscalationPriority({
  priority,
}: {
  priority: Escalation["priority"];
}) {
  return (
    <Badge
      className={String(priority) === "high" ? "badge-rose" : "badge-amber"}
    >
      {label(String(priority))}
    </Badge>
  );
}

export default function QueuePage() {
  return (
    <>
      <PageHeader
        title="Human review"
        description="Verify uncertain payments and resolve critical cases that need a human decision."
      />
      <Suspense fallback={<LoadingState />}>
        <ReviewQueue />
      </Suspense>
    </>
  );
}

function ReviewQueue() {
  const searchParams = useSearchParams();
  const tab =
    searchParams.get("tab") === "escalations" ? "escalations" : "claims";
  const [claimPage, setClaimPage] = useState(1);
  const [escalationPage, setEscalationPage] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const [due, setDue] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const claims = useQuery({
    queryKey: keys.claims(claimPage),
    queryFn: () => api.claims(claimPage),
    refetchInterval: claimPage > 1 ? 5000 : false,
  });
  const escalations = useQuery({
    queryKey: keys.escalations(escalationPage),
    queryFn: () => api.escalations(escalationPage),
    refetchInterval: escalationPage > 1 ? 5000 : false,
  });
  const items = claims.data?.items || [];
  const claim = items.find((c) => c.id === selected) || items[0];
  return (
    <>
      <nav className="tabs" aria-label="Human review categories">
        <Link
          href="/queue"
          aria-current={tab === "claims" ? "page" : undefined}
          className={"tab " + (tab === "claims" ? "active" : "")}
        >
          <FileCheck2 size={16} />
          Claim reviews <Badge>{claims.data?.total ?? "…"}</Badge>
        </Link>
        <Link
          href="/queue?tab=escalations"
          aria-current={tab === "escalations" ? "page" : undefined}
          className={"tab " + (tab === "escalations" ? "active" : "")}
        >
          <AlertTriangle size={16} />
          Critical escalations <Badge>{escalations.data?.total ?? "…"}</Badge>
        </Link>
      </nav>
      {tab === "claims" ? (
        claims.isPending ? (
          <LoadingState />
        ) : claims.isError ? (
          <ErrorState error={claims.error} retry={() => claims.refetch()} />
        ) : !claim ? (
          <div className="panel">
            <EmptyState
              title="No claims awaiting review"
              description="Payment claims that need staff verification will appear here."
              action={
                <Button asChild variant="outline">
                  <Link href="/receivables">View receivables</Link>
                </Button>
              }
            />
            {claimPage > 1 && (
              <Pagination
                page={claimPage}
                size={20}
                total={claims.data.total}
                onPage={setClaimPage}
              />
            )}
          </div>
        ) : (
          <div className="queue-grid">
            <div className="ledger-panel self-start overflow-hidden">
              <div className="panel-head">
                <h2>Pending claims</h2>
                <Badge>{claims.data.total}</Badge>
              </div>
              {items.map((c) => (
                <button
                  className={
                    "queue-item " + (c.id === claim.id ? "selected" : "")
                  }
                  key={c.id}
                  onClick={() => setSelected(c.id)}
                  aria-pressed={c.id === claim.id}
                >
                  <div className="flex justify-between gap-2">
                    <strong>{c.learner_name}</strong>
                    <Badge className="badge-amber">{label(c.status)}</Badge>
                  </div>
                  <p className="muted text-xs">{c.guardian_name}</p>
                  <div className="flex justify-between items-center">
                    <strong>{money(c.claimed_amount_paise)}</strong>
                    <span className="muted text-xs">
                      <Time value={c.created_at} />
                    </span>
                  </div>
                </button>
              ))}
              <Pagination
                page={claimPage}
                size={20}
                total={claims.data.total}
                onPage={(p) => {
                  setClaimPage(p);
                  setSelected(null);
                }}
              />
            </div>
            <ClaimDetail
              key={claim.id}
              claim={claim}
              view={() => setDue(claim.due_id)}
              confirm={setConfirm}
            />
          </div>
        )
      ) : escalations.isPending ? (
        <LoadingState />
      ) : escalations.isError ? (
        <ErrorState
          error={escalations.error}
          retry={() => escalations.refetch()}
        />
      ) : (
        <section className="ledger-panel">
          <div className="panel-head">
            <div>
              <h2>Critical escalations</h2>
              <p>Review the case and supporting records before resolving it.</p>
            </div>
          </div>
          {escalations.data.items.length ? (
            <>
              <ul
                className="divide-y sm:hidden"
                aria-label="Critical escalations"
              >
                {escalations.data.items.map((e) => (
                  <li key={e.id} className="p-4 space-y-3">
                    <div className="flex justify-between items-start gap-3">
                      <div>
                        <p className="font-semibold">{e.learner_name}</p>
                        <p className="muted text-xs mt-1">{e.guardian_name}</p>
                      </div>
                      <EscalationPriority priority={e.priority} />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <Badge className="badge-rose">
                        {label(e.reason_code)}
                      </Badge>
                      <span className="muted text-xs">
                        <Time value={e.created_at} />
                      </span>
                    </div>
                    <p className="text-sm leading-relaxed">{e.summary}</p>
                    <EscalationActions
                      escalation={e}
                      view={() => setDue(e.due_id)}
                      review={() =>
                        setConfirm({ kind: "resolve", escalation: e })
                      }
                    />
                  </li>
                ))}
              </ul>
              <div className="table-wrap hidden sm:block">
                <table className="data-table">
                  <thead>
                    <tr>
                      {[
                        "Learner / guardian",
                        "Reason",
                        "Priority",
                        "Summary",
                        "Created",
                        "Actions",
                      ].map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {escalations.data.items.map((e) => (
                      <tr key={e.id}>
                        <td>
                          <strong>{e.learner_name}</strong>
                          <p className="muted mt-1">{e.guardian_name}</p>
                        </td>
                        <td>
                          <Badge className="badge-rose">
                            {label(e.reason_code)}
                          </Badge>
                        </td>
                        <td>
                          <EscalationPriority priority={e.priority} />
                        </td>
                        <td className="min-w-[210px] max-w-[330px]">
                          {e.summary}
                        </td>
                        <td>
                          <Time value={e.created_at} />
                        </td>
                        <td>
                          <EscalationActions
                            escalation={e}
                            view={() => setDue(e.due_id)}
                            review={() =>
                              setConfirm({ kind: "resolve", escalation: e })
                            }
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <EmptyState
              title={
                escalationPage > 1
                  ? "No escalations on this page"
                  : "All escalations resolved"
              }
              description={
                escalationPage > 1
                  ? "Return to an earlier page to review remaining escalations."
                  : undefined
              }
            />
          )}
          <Pagination
            page={escalationPage}
            size={20}
            total={escalations.data.total}
            onPage={setEscalationPage}
          />
        </section>
      )}
      <DueDrawer id={due} onClose={() => setDue(null)} />
      {confirm && (
        <ConfirmDialog confirm={confirm} close={() => setConfirm(null)} />
      )}
    </>
  );
}
