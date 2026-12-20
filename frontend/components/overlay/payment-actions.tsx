"use client";
import { useState } from "react";
import Link from "next/link";
import { Copy, ExternalLink, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import type { DueRow } from "@/types/api";
import { api } from "@/lib/api";
import { istDateInput, money } from "@/lib/format";
import { useAction } from "@/hooks/use-action";
import { Button } from "@/components/ui/button";
import { InteractiveHoverButton } from "@/components/ui/interactive-hover-button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
export function ClaimDialog({
  due,
  close,
}: {
  due: DueRow;
  close: () => void;
}) {
  const [amount, setAmount] = useState(
    String((due.amount_paise - due.paid_paise) / 100),
  );
  const [ref, setRef] = useState("");
  const [date, setDate] = useState(() => istDateInput());
  const [method, setMethod] = useState("upi");
  const action = useAction(
    () =>
      api.logClaim(due.id, {
        claimed_amount_paise: Math.round(Number(amount) * 100),
        reference_hint: ref.trim() || undefined,
        payment_date: date,
        method,
      }),
    "Payment claim recorded",
  );
  const result = action.data?.result;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !action.isPending) close();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Log payment claim</DialogTitle>
          <DialogDescription>
            {due.guardian_name} · {due.learner_name}
          </DialogDescription>
        </DialogHeader>
        {result ? (
          <div className="space-y-4">
            <div
              className={
                "border rounded-lg p-4 " +
                (result.status === "verified"
                  ? "bg-success-surface"
                  : "bg-warning-surface")
              }
            >
              <Badge
                className={
                  result.status === "verified" ? "badge-green" : "badge-amber"
                }
              >
                {result.status.replaceAll("_", " ")}
              </Badge>
              <h3 className="font-semibold text-lg mt-3">
                {result.status === "verified"
                  ? "Payment verified"
                  : "Accounts review required"}
              </h3>
              <p className="text-sm muted mt-2">
                {result.status === "verified"
                  ? "Matching transaction reconciled."
                  : "Reminders are paused while the accounts team confirms the claim."}
              </p>
              <p className="mt-3 text-sm">
                Confidence: <strong>{result.confidence_score}%</strong>
              </p>
            </div>
            <Button className="w-full" onClick={close}>
              Done
            </Button>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              action.mutate();
            }}
            className="space-y-4"
          >
            <label className="label">
              Claimed amount (₹)
              <Input
                type="number"
                min=".01"
                step=".01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </label>
            <label className="label">
              Transaction reference (optional)
              <Input
                value={ref}
                onChange={(e) => setRef(e.target.value)}
                placeholder="UPI reference / bank reference"
              />
            </label>
            <div className="form-grid">
              <label className="label">
                Payment date
                <Input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                  max={istDateInput()}
                />
              </label>
              <label className="label">
                Method
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                >
                  <option value="upi">UPI</option>
                  <option value="bank_transfer">Bank transfer</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="other">Other</option>
                </select>
              </label>
            </div>
            {action.isError && (
              <p role="alert" className="text-destructive text-sm">
                {action.error.message}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={close}>
                Cancel
              </Button>
              <InteractiveHoverButton
                disabled={action.isPending || Number(amount) <= 0}
                type="submit"
                text={action.isPending ? "Verifying…" : "Verify claim"}
              />
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
export function PaymentDialog({
  due,
  close,
}: {
  due: DueRow;
  close: () => void;
}) {
  const [amount, setAmount] = useState(
    String((due.amount_paise - due.paid_paise) / 100),
  );
  const link = useAction(
    () => api.paymentLink(due.id, Math.round(Number(amount) * 100)),
    "Payment link generated",
  );
  const simulate = useAction(
    (id: string) => api.simulate(id),
    "Simulated payment verified",
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !link.isPending && !simulate.isPending) close();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Generate payment link</DialogTitle>
          <DialogDescription>
            {due.learner_name} · {money(due.amount_paise - due.paid_paise)}{" "}
            outstanding
          </DialogDescription>
        </DialogHeader>
        {simulate.isSuccess ? (
          <div className="state">
            <div>
              <CheckCircle2 size={42} className="text-success mx-auto mb-3" />
              <h3 className="font-semibold">Payment verified</h3>
              <p className="muted mt-2">The due balance has been updated.</p>
              <Button className="mt-4" onClick={close}>
                Done
              </Button>
            </div>
          </div>
        ) : link.data ? (
          <div className="space-y-4">
            <Badge
              className={link.data.is_simulated ? "badge-amber" : "badge-green"}
            >
              {link.data.is_simulated
                ? "Simulated payment"
                : link.data.provider}
            </Badge>
            <div className="flex gap-2">
              <Input readOnly value={link.data.url} aria-label="Payment link" />
              <Button
                variant="outline"
                size="icon"
                aria-label="Copy payment link"
                onClick={() =>
                  navigator.clipboard
                    .writeText(link.data!.url)
                    .then(() => toast.success("Link copied"))
                    .catch(() => toast.error("Could not copy link"))
                }
              >
                <Copy />
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {(() => {
                const isInternal =
                  link.data.url.startsWith("/") ||
                  (typeof window !== "undefined" &&
                    (() => {
                      try {
                        return (
                          new URL(link.data.url, window.location.origin).origin ===
                          window.location.origin
                        );
                      } catch {
                        return false;
                      }
                    })());
                return (
                  <Button variant="outline" asChild>
                    {isInternal ? (
                      <Link href={link.data.url} onClick={close}>
                        Open link <ExternalLink />
                      </Link>
                    ) : (
                      <a href={link.data.url} target="_blank" rel="noopener noreferrer">
                        Open link <ExternalLink />
                      </a>
                    )}
                  </Button>
                );
              })()}
              {link.data.provider === "mock" && link.data.is_simulated && (
                <InteractiveHoverButton
                  disabled={simulate.isPending}
                  onClick={() => simulate.mutate(link.data!.payment_id)}
                  text={simulate.isPending ? "Verifying…" : "Simulate payment"}
                />
              )}
            </div>
            {simulate.isError && (
              <p role="alert" className="text-destructive text-sm">
                {simulate.error.message}
              </p>
            )}
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              link.mutate();
            }}
          >
            <label className="label">
              Payment amount (₹)
              <Input
                type="number"
                min=".01"
                max={(due.amount_paise - due.paid_paise) / 100}
                step=".01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
            {link.isError && (
              <p role="alert" className="text-destructive mt-2">
                {link.error.message}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={close}>
                Cancel
              </Button>
              <InteractiveHoverButton
                type="submit"
                disabled={link.isPending || Number(amount) <= 0}
                text={link.isPending ? "Generating…" : "Generate link"}
              />
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
