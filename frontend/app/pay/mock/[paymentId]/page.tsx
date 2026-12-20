"use client";
import { useParams } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, ShieldCheck, CreditCard } from "lucide-react";
import { APP_NAME } from "@/lib/config";
import { AccessGate } from "@/components/dashboard/shell";
import { useAction } from "@/hooks/use-action";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { InteractiveHoverButton } from "@/components/ui/interactive-hover-button";
import { Badge } from "@/components/ui/badge";
import { money } from "@/lib/format";
function Payment() {
  const { paymentId } = useParams<{ paymentId: string }>();
  const action = useAction(() => api.simulate(paymentId), "Payment verified");
  return (
    <main className="min-h-screen grid place-items-center p-4">
      <div className="ledger-panel w-full max-w-[440px] p-7">
        <div className="wordmark">
          {APP_NAME.toLowerCase()}
          <span className="text-primary">.</span>
        </div>
        <Badge className="badge-amber mt-6">
          Simulated payment, no real money
        </Badge>
        {action.isSuccess ? (
          <div className="text-center mt-7">
            <CheckCircle2 size={50} className="text-success mx-auto mb-4" />
            <h1 className="text-2xl font-semibold tracking-tight">
              Payment verified
            </h1>
            <p className="muted mt-3">
              Updated outstanding balance for {action.data.due.learner_name}:{" "}
              {money(action.data.due.amount_paise - action.data.due.paid_paise)}
              .
            </p>
            <Button asChild className="mt-6 w-full">
              <Link href="/receivables">Return to receivables</Link>
            </Button>
          </div>
        ) : (
          <>
            <div className="icon-tile mt-7 !h-12 !w-12">
              <CreditCard size={24} />
            </div>
            <h1 className="text-2xl font-semibold mt-4 tracking-tight">
              Complete simulated payment
            </h1>
            <p className="muted mt-2">
              Confirm the demo transaction to update the fee balance.
            </p>
            {action.isError && (
              <p role="alert" className="text-destructive mt-3">
                {action.error.message}
              </p>
            )}
            <InteractiveHoverButton
              className="w-full mt-6"
              disabled={action.isPending}
              onClick={() => action.mutate()}
              text={action.isPending ? "Verifying…" : "Simulate payment"}
            />
            <p className="flex gap-2 items-center muted text-xs mt-4">
              <ShieldCheck size={16} /> Synthetic transaction only
            </p>
          </>
        )}
      </div>
    </main>
  );
}
export default function MockPaymentPage() {
  return (
    <AccessGate>
      <Payment />
    </AccessGate>
  );
}
