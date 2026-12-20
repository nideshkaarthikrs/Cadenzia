"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  CheckCircle2,
  FileCheck2,
  ExternalLink,
  Clock3,
  AlertTriangle,
} from "lucide-react";
import { api } from "@/lib/api";
import { keys } from "@/lib/query-keys";
import { money, date, label } from "@/lib/format";
import { useAction } from "@/hooks/use-action";
import type { Claim, Escalation } from "@/types/api";
import { Button } from "@/components/ui/button";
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
  const [resume, setResume] = useState(true);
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
            <label className="flex items-center gap-2 mt-4">
              <input
                type="checkbox"
                checked={resume}
                onChange={(e) => setResume(e.target.checked)}
              />
              Resume reminders
            </label>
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
            <Button
              variant={confirm.kind === "reject" ? "destructive" : "default"}
              disabled={action.isPending || !notes.trim()}
            >
              {action.isPending ? "Saving…" : title}
            </Button>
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
    <section className="panel p-5 space-y-5">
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
      <div className="bg-muted rounded-lg p-4 grid grid-cols-2 gap-4">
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
                  ? "border-primary bg-emerald-50/30"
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
export default function QueuePage() {
  const [tab, setTab] = useState<"claims" | "escalations">("claims");
  const [claimPage, setClaimPage] = useState(1);
  const [escalationPage, setEscalationPage] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const [due, setDue] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const claims = useQuery({
    queryKey: keys.claims(claimPage),
    queryFn: () => api.claims(claimPage),
    refetchInterval: 5000,
  });
  const escalations = useQuery({
    queryKey: keys.escalations(escalationPage),
    queryFn: () => api.escalations(escalationPage),
    refetchInterval: 5000,
  });
  const items = claims.data?.items || [];
  const claim = items.find((c) => c.id === selected) || items[0];
  return (
    <>
      <PageHeader
        title="Resolution queue"
        description="Review uncertain payment claims and cases that need human judgement."
      />
      <div className="tabs" role="tablist" aria-label="Review queues">
        <button
          role="tab"
          aria-selected={tab === "claims"}
          className={"tab " + (tab === "claims" ? "active" : "")}
          onClick={() => setTab("claims")}
        >
          <FileCheck2 size={16} />
          Claim reviews <Badge>{claims.data?.total ?? "…"}</Badge>
        </button>
        <button
          role="tab"
          aria-selected={tab === "escalations"}
          className={"tab " + (tab === "escalations" ? "active" : "")}
          onClick={() => setTab("escalations")}
        >
          <AlertTriangle size={16} />
          Escalations <Badge>{escalations.data?.total ?? "…"}</Badge>
        </button>
      </div>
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
            <div className="panel self-start overflow-hidden">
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
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Open escalations</h2>
              <p>Cases requiring staff resolution.</p>
            </div>
          </div>
          {escalations.data.items.length ? (
            <div className="table-wrap">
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
                        <Badge
                          className={
                            String(e.priority) === "high"
                              ? "badge-rose"
                              : "badge-amber"
                          }
                        >
                          {label(String(e.priority))}
                        </Badge>
                      </td>
                      <td className="min-w-[210px] max-w-[330px]">
                        {e.summary}
                      </td>
                      <td>
                        <Time value={e.created_at} />
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setDue(e.due_id)}
                          >
                            View due
                          </Button>
                          {e.call_id && (
                            <Button asChild size="sm" variant="outline">
                              <Link
                                prefetch={false}
                                href={
                                  "/voice-console?due_id=" +
                                  e.due_id +
                                  "&call_id=" +
                                  e.call_id
                                }
                              >
                                Call history
                              </Link>
                            </Button>
                          )}
                          <Button
                            size="sm"
                            onClick={() =>
                              setConfirm({ kind: "resolve", escalation: e })
                            }
                          >
                            Resolve
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="All escalations resolved" />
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
