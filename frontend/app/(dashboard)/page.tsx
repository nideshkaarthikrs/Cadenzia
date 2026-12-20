"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  CircleDollarSign,
  ShieldCheck,
  Clock3,
  CheckCircle2,
  AlertTriangle,
  CalendarClock,
  FileCheck2,
  RefreshCw,
  Wallet,
} from "lucide-react";
import { api } from "@/lib/api";
import { keys } from "@/lib/query-keys";
import { money } from "@/lib/format";
import {
  KpiCard,
  PageHeader,
  Time,
  LoadingState,
  ErrorState,
  EmptyState,
} from "@/components/dashboard/primitives";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DueDrawer } from "@/components/dashboard/due-drawer";
import {
  CostChart,
  ResolutionDonut,
  VerificationTrend,
} from "@/components/charts/analytics";
const icons = {
  verified: CheckCircle2,
  paused: Clock3,
  escalated: AlertTriangle,
  ptp: CalendarClock,
  reminder_prevented: ShieldCheck,
};
export default function OverviewPage() {
  const [due, setDue] = useState<string | null>(null);
  const overview = useQuery({
    queryKey: keys.overview,
    queryFn: api.overview,
    refetchInterval: 5000,
  });
  const trend = useQuery({
    queryKey: keys.trend,
    queryFn: api.trend,
    refetchInterval: 5000,
  });
  const breakdown = useQuery({
    queryKey: keys.breakdown,
    queryFn: api.breakdown,
    refetchInterval: 5000,
  });
  const feed = useQuery({
    queryKey: keys.feed,
    queryFn: api.feed,
    refetchInterval: 5000,
  });
  const benchmark = useQuery({
    queryKey: keys.benchmark,
    queryFn: api.benchmark,
  });
  const d = overview.data;
  const fixed =
    benchmark.data?.fixed_calling.cost_per_verified_resolution_paise ??
    d?.cost_per_verified_resolution_paise.fixed_calling ??
    0;
  const routing =
    benchmark.data?.routing.cost_per_verified_resolution_paise ??
    d?.cost_per_verified_resolution_paise.routing ??
    0;
  const saved = fixed ? Math.round((1 - routing / fixed) * 100) : 0;
  return (
    <>
      <PageHeader
        title="Overview"
        description="Verified collections and resolution performance across your institute."
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => {
                overview.refetch();
                trend.refetch();
                breakdown.refetch();
                feed.refetch();
                benchmark.refetch();
              }}
            >
              <RefreshCw /> Refresh
            </Button>
            <Button asChild>
              <Link href="/receivables">
                View receivables <ArrowRight />
              </Link>
            </Button>
          </>
        }
      />
      {overview.isPending ? (
        <div className="panel">
          <LoadingState rows={2} />
        </div>
      ) : overview.isError ? (
        <ErrorState error={overview.error} retry={() => overview.refetch()} />
      ) : (
        d && (
          <>
            <div className="flex items-center gap-2 mb-3 text-xs muted">
              <span className="w-2 h-2 rounded-full bg-emerald-600" />{" "}
              Collection performance{" "}
              {d.is_seeded_data && <Badge>Demo data</Badge>}
              <span className="ml-auto">Updates every 5s</span>
            </div>
            <div className="kpi-grid">
              <KpiCard
                title="Verified recovered"
                value={d.verified_recovered_paise}
                currency
                icon={<Wallet size={16} />}
                description="Reconciled payments"
              />
              <KpiCard
                title="Cost per resolution"
                value={d.cost_per_verified_resolution_paise.routing}
                currency
                icon={<CircleDollarSign size={16} />}
                delta={
                  d.cost_per_verified_resolution_paise.fixed_calling
                    ? Math.round(
                        (1 -
                          d.cost_per_verified_resolution_paise.routing /
                            d.cost_per_verified_resolution_paise
                              .fixed_calling) *
                          100,
                      ) + "% saved"
                    : undefined
                }
                description={
                  "vs " +
                  money(d.cost_per_verified_resolution_paise.fixed_calling)
                }
              />
              <KpiCard
                title="Reminders prevented"
                value={d.incorrect_reminders_prevented}
                icon={<ShieldCheck size={16} />}
                description="Incorrect outreach avoided"
              />
              <KpiCard
                title="Claims auto-verified"
                value={d.claims_auto_verified}
                icon={<FileCheck2 size={16} />}
                description={
                  <Link
                    className="text-primary underline-offset-2 hover:underline"
                    href="/queue"
                  >
                    {d.claims_pending_review} pending review
                  </Link>
                }
              />
              <KpiCard
                title="Staff hours saved"
                value={d.staff_hours_saved}
                tooltip={
                  d.staff_hours_assumptions.minutes_per_manual_call +
                  " minutes per manual call; " +
                  d.staff_hours_assumptions.minutes_per_manual_claim_check +
                  " minutes per manual claim check."
                }
                description="Estimated manual effort"
              />
            </div>
          </>
        )
      )}
      <div className="chart-grid mt-5">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Verification trend</h2>
              <p>Verified recovery over the last 30 days</p>
            </div>
            <Badge>30 days</Badge>
          </div>
          {trend.isPending ? (
            <LoadingState />
          ) : trend.isError ? (
            <ErrorState error={trend.error} retry={() => trend.refetch()} />
          ) : trend.data.points.length ? (
            <VerificationTrend data={trend.data} />
          ) : (
            <EmptyState title="No recovery data" />
          )}
        </section>
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Routing efficiency</h2>
              <p>Cost per verified resolution</p>
            </div>
            <Badge className="badge-green">{saved}% saved</Badge>
          </div>
          <div className="flex gap-4 px-5 pb-1 text-xs muted">
            <span className="flex items-center gap-2">
              <span className="w-2 h-2 bg-primary rounded-sm" /> Routing
            </span>
            <span className="flex items-center gap-2">
              <span className="w-2 h-2 bg-[#c8d5d1] rounded-sm" /> Fixed calling
            </span>
            {benchmark.data?.is_simulated && (
              <span className="ml-auto">Simulated</span>
            )}
          </div>
          <CostChart routing={routing} fixed={fixed} />
        </section>
      </div>
      <div className="chart-grid mt-5">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Recent activity</h2>
              <p>Latest verification and resolution events</p>
            </div>
            <Button asChild size="sm" variant="ghost">
              <Link href="/receivables">
                Receivables <ArrowRight />
              </Link>
            </Button>
          </div>
          {feed.isPending ? (
            <LoadingState />
          ) : feed.isError ? (
            <ErrorState error={feed.error} retry={() => feed.refetch()} />
          ) : feed.data.items.length ? (
            feed.data.items.map((item) => {
              const Icon = icons[item.kind];
              return (
                <button
                  key={item.id}
                  className="activity-row"
                  onClick={() => setDue(item.due_id)}
                >
                  <span
                    className={
                      "icon-tile " +
                      (item.kind === "escalated"
                        ? "!bg-rose-50 !text-rose-600"
                        : item.kind === "paused"
                          ? "!bg-amber-50 !text-amber-700"
                          : "")
                    }
                  >
                    <Icon size={17} />
                  </span>
                  <span className="flex-1 text-[13px] font-medium">
                    {item.message}
                  </span>
                  <span className="muted text-xs whitespace-nowrap">
                    <Time value={item.created_at} />
                  </span>
                  <ArrowRight size={14} className="muted shrink-0" />
                </button>
              );
            })
          ) : (
            <EmptyState title="No recent activity" />
          )}
        </section>
        <div className="space-y-4 min-w-0">
          <section className="panel">
            <div className="panel-head">
              <div>
                <h2>Resolution breakdown</h2>
                <p>Current outcomes by fee due</p>
              </div>
            </div>
            {breakdown.isPending ? (
              <LoadingState />
            ) : breakdown.isError ? (
              <ErrorState
                error={breakdown.error}
                retry={() => breakdown.refetch()}
              />
            ) : (
              <ResolutionDonut data={breakdown.data} />
            )}
          </section>
          <section className="panel">
            <div className="panel-head">
              <div>
                <h2>Payment promises</h2>
                <p>Commitments this week</p>
              </div>
              <Clock3 size={17} className="muted" />
            </div>
            {d && (
              <div className="grid grid-cols-3 divide-x px-5 pb-5">
                <div>
                  <p className="muted text-xs">Due</p>
                  <strong className="text-2xl">{d.ptp.due_this_week}</strong>
                </div>
                <div className="pl-4">
                  <p className="muted text-xs">Kept</p>
                  <strong className="text-2xl text-primary">
                    {d.ptp.kept}
                  </strong>
                </div>
                <div className="pl-4">
                  <p className="muted text-xs">Broken</p>
                  <strong className="text-2xl text-rose-600">
                    {d.ptp.broken}
                  </strong>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
      <DueDrawer id={due} onClose={() => setDue(null)} />
    </>
  );
}
