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
  ShieldCheck,
  ReceiptText,
  Wallet,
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
import { InteractiveHoverLink } from "@/components/ui/interactive-hover-button";
import { Badge } from "@/components/ui/badge";
import { DueDrawer } from "@/components/dashboard/due-drawer";
import { ResolutionDonut, VerificationTrend } from "@/components/charts/analytics";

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
    queryFn: ({ signal }) => getOutstandingFees(signal),
    staleTime: 60000,
    refetchInterval: false,
    refetchOnWindowFocus: false,
  });
  const escalations = useQuery({
    queryKey: keys.escalations(),
    queryFn: () => api.escalations(),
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
  const d = overview.data;

  return (
    <>
      <PageHeader
        title="Overview"
        description="Track outstanding fee balances, collections, and cases that need attention."
        actions={
          <InteractiveHoverLink href="/receivables" text="View receivables" />
        }
      />
      <div className="flex items-center gap-2 mb-3 text-xs muted">
        <span className="font-medium text-foreground">Collection summary</span>
        {d?.is_seeded_data && <Badge className="badge-amber">Demo data</Badge>}
        <span className="ml-auto flex gap-2 items-center">
          <span className="w-1.5 h-1.5 rounded-full bg-success" />
          Updates every 5s
        </span>
      </div>
      <div className="kpi-grid overview-kpi-grid">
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
      <div className="overview-grid">
        <div className="overview-section">
          <section className="panel overview-trend">
            <div className="panel-head">
              <div>
                <h2>Verified collections trend</h2>
                <p>Reconciled payment history</p>
              </div>
              <Link href="/analytics" className="section-link">
                Analytics <ArrowRight size={14} />
              </Link>
            </div>
            {trend.isPending ? (
              <LoadingState />
            ) : trend.isError ? (
              <ErrorState error={trend.error} retry={() => trend.refetch()} />
            ) : trend.data.points.length ? (
              <VerificationTrend data={trend.data} />
            ) : (
              <EmptyState title="No collection history" />
            )}
          </section>
        <section className="panel overview-activity mt-6">
          <div className="panel-head">
            <div>
              <h2>Recent activity</h2>
              <p>Latest verification and resolution events</p>
            </div>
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
                        ? "!bg-critical-surface !text-critical"
                        : item.kind === "paused"
                          ? "!bg-warning-surface !text-warning"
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
                  <ArrowRight size={14} className="activity-arrow muted shrink-0" />
                </button>
              );
            })
          ) : (
            <EmptyState title="No recent activity" />
          )}
        </section>
        </div>
        <aside className="overview-side min-w-0">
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
                <div className="grid grid-cols-3 divide-x pb-5">
                  <div>
                    <p className="muted text-xs">Due</p>
                    <strong className="text-2xl">{d.ptp.due_this_week}</strong>
                  </div>
                  <div className="pl-4">
                    <p className="muted text-xs">Kept</p>
                    <strong className="text-2xl text-success">
                      {d.ptp.kept}
                    </strong>
                  </div>
                  <div className="pl-4">
                    <p className="muted text-xs">Broken</p>
                    <strong className="text-2xl text-critical">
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
            ) : breakdown.data.slices.some((slice) => slice.count > 0) ? (
              <ResolutionDonut data={breakdown.data} />
            ) : (
              <EmptyState
                title="No fee dues yet"
                description="Import fee dues to see collection outcomes."
              />
            )}
          </section>
        </aside>
      </div>
      <DueDrawer id={due} onClose={() => setDue(null)} />
    </>
  );
}
