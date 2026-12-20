"use client";
import { useState, type ComponentProps } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Clock3,
  CheckCircle2,
  AlertTriangle,
  CalendarClock,
  FileCheck2,
  RefreshCw,
  ShieldCheck,
  Wallet,
  ReceiptText,
} from "lucide-react";
import { api, getOutstandingFees } from "@/lib/api";
import { keys } from "@/lib/query-keys";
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

function OperationalKpi({
  value,
  error,
  retry,
  ...props
}: Omit<ComponentProps<typeof KpiCard>, "value"> & {
  value?: number;
  error: Error | null;
  retry: () => void;
}) {
  if (error || value === undefined) {
    return (
      <article className="panel kpi-card">
        <div className="kpi-title">
          <span>{props.title}</span>
          {props.icon}
        </div>
        {error ? (
          <div className="mt-3">
            <p className="text-sm text-destructive" title={error.message}>
              Unable to load
            </p>
            <Button variant="ghost" size="sm" onClick={retry}>
              Retry
            </Button>
          </div>
        ) : (
          <div
            className="skeleton h-8 w-2/3 mt-3"
            role="status"
            aria-label={"Loading " + props.title}
          />
        )}
      </article>
    );
  }
  return <KpiCard {...props} value={value} />;
}

export default function OverviewPage() {
  const [due, setDue] = useState<string | null>(null);
  const overview = useQuery({
    queryKey: keys.overview,
    queryFn: api.overview,
    refetchInterval: 5000,
  });
  const outstanding = useQuery({
    queryKey: keys.outstanding,
    queryFn: getOutstandingFees,
    refetchInterval: 5000,
  });
  const escalations = useQuery({
    queryKey: keys.escalations(),
    queryFn: () => api.escalations(),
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
  const d = overview.data;

  function refresh() {
    overview.refetch();
    outstanding.refetch();
    escalations.refetch();
    trend.refetch();
    breakdown.refetch();
    feed.refetch();
  }

  return (
    <>
      <PageHeader
        title="Overview"
        description="Track outstanding fee balances, collections, and cases that need attention."
        actions={
          <>
            <Button variant="outline" onClick={refresh}>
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
      <div className="flex items-center gap-2 mb-3 text-xs muted">
        <span className="w-2 h-2 rounded-full bg-emerald-600" />
        Collection summary {d?.is_seeded_data && <Badge>Demo data</Badge>}
        <span className="ml-auto">Updates every 5s</span>
      </div>
      <div className="kpi-grid">
        <OperationalKpi
          title="Outstanding fees"
          value={outstanding.data}
          error={outstanding.error}
          retry={() => outstanding.refetch()}
          currency
          icon={<ReceiptText size={16} />}
          description="Unpaid fee balances"
        />
        <OperationalKpi
          title="Verified collections"
          value={d?.verified_recovered_paise}
          error={overview.error}
          retry={() => overview.refetch()}
          currency
          icon={<Wallet size={16} />}
          description="Reconciled payments"
        />
        <OperationalKpi
          title="Pending claim reviews"
          value={d?.claims_pending_review}
          error={overview.error}
          retry={() => overview.refetch()}
          icon={<FileCheck2 size={16} />}
          description={
            <Link className="text-primary hover:underline" href="/queue">
              Review claims
            </Link>
          }
        />
        <OperationalKpi
          title="Open escalations"
          value={escalations.data?.total}
          error={escalations.error}
          retry={() => escalations.refetch()}
          icon={<AlertTriangle size={16} />}
          description={
            <Link
              className="text-primary hover:underline"
              href="/queue?tab=escalations"
            >
              Review escalations
            </Link>
          }
        />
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
                <h2>Payment promises</h2>
                <p>Commitments this week</p>
              </div>
              <Clock3 size={17} className="muted" />
            </div>
            {overview.isPending ? (
              <LoadingState rows={1} />
            ) : overview.isError ? (
              <ErrorState
                error={overview.error}
                retry={() => overview.refetch()}
              />
            ) : (
              d && (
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
              )
            )}
          </section>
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
        </div>
      </div>
      <section className="panel mt-5">
        <div className="panel-head">
          <div>
            <h2>Verified collections trend</h2>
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
      <DueDrawer id={due} onClose={() => setDue(null)} />
    </>
  );
}
