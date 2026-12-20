"use client";
import { useQuery } from "@tanstack/react-query";
import { FileCheck2, ShieldCheck, Wallet } from "lucide-react";
import { api } from "@/lib/api";
import { keys } from "@/lib/query-keys";
import { money, number } from "@/lib/format";
import { useAction } from "@/hooks/use-action";
import {
  ErrorState,
  EmptyState,
  KpiCard,
  LoadingState,
  PageHeader,
} from "@/components/dashboard/primitives";
import { CostChart, VerificationTrend } from "@/components/charts/analytics";
import { Button } from "@/components/ui/button";
import { InteractiveHoverButton } from "@/components/ui/interactive-hover-button";
import { Badge } from "@/components/ui/badge";

export default function AnalyticsPage() {
  const overview = useQuery({
    queryKey: keys.overview,
    queryFn: api.overview,
    refetchInterval: 5000,
  });
  const benchmark = useQuery({
    queryKey: keys.benchmark,
    queryFn: api.benchmark,
  });
  const trend = useQuery({
    queryKey: keys.trend,
    queryFn: api.trend,
    refetchInterval: 5000,
  });
  const runBenchmark = useAction(
    () => api.runBenchmark(),
    "Benchmark completed",
  );
  const d = overview.data;
  const b = benchmark.data;
  const comparison = b
    ? {
        routing: b.routing.cost_per_verified_resolution_paise,
        fixed: b.fixed_calling.cost_per_verified_resolution_paise,
      }
    : d
      ? {
          routing: d.cost_per_verified_resolution_paise.routing,
          fixed: d.cost_per_verified_resolution_paise.fixed_calling,
        }
      : null;

  return (
    <>
      <PageHeader
        title="Analytics"
        description="Track collection outcomes, verification and routing performance."
        actions={
          <InteractiveHoverButton
            onClick={() => runBenchmark.mutate()}
            disabled={runBenchmark.isPending}
            text={runBenchmark.isPending ? "Running…" : "Run benchmark"}
          />
        }
      />
      {overview.isPending ? (
        <div className="panel">
          <LoadingState rows={2} />
        </div>
      ) : overview.isError ? (
        <ErrorState error={overview.error} retry={() => overview.refetch()} />
      ) : d ? (
        <>
          <div className="flex items-center gap-2 mb-3 text-xs muted">
            <span className="w-2 h-2 rounded-full bg-primary" />
            Collection outcomes{" "}
            {d.is_seeded_data && <Badge className="badge-amber">Demo data</Badge>}
            <span className="ml-auto">Updates every 5s</span>
          </div>
          <div className="kpi-grid analytics-kpi-grid">
            <KpiCard
              title="Verified collections"
              value={d.verified_recovered_paise}
              currency
              icon={<Wallet size={16} />}
              description="Reconciled payments"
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
              description="Automatically matched claims"
            />
            <KpiCard
              title="Pending claim reviews"
              value={d.claims_pending_review}
              description="Awaiting a human decision"
            />
          </div>
        </>
      ) : null}
      <div className="chart-grid mt-5">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Routing efficiency</h2>
              <p>Cost per verified resolution</p>
            </div>
          </div>
          {comparison ? (
            <>
              <div className="flex flex-wrap gap-4 px-5 pb-1 text-xs muted">
                <span className="flex items-center gap-2">
                  <span className="w-2 h-2 bg-primary rounded-sm" /> Routing
                </span>
                <span className="flex items-center gap-2">
                  <span className="w-2 h-2 bg-chart-baseline rounded-sm" />{" "}
                  Fixed calling
                </span>
                {b?.is_simulated && <span className="ml-auto">Simulated</span>}
              </div>
              <CostChart
                routing={comparison.routing}
                fixed={comparison.fixed}
              />
            </>
          ) : overview.isPending || benchmark.isPending ? (
            <LoadingState />
          ) : (
            <ErrorState
              error={overview.error || benchmark.error}
              retry={() => {
                overview.refetch();
                benchmark.refetch();
              }}
            />
          )}
        </section>
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Benchmark results</h2>
              <p>Policy routing compared with fixed calling</p>
            </div>
            {b?.is_simulated && (
              <Badge className="badge-amber">Simulated</Badge>
            )}
          </div>
          {benchmark.isPending ? (
            <LoadingState />
          ) : benchmark.isError ? (
            <ErrorState
              error={benchmark.error}
              retry={() => benchmark.refetch()}
            />
          ) : b ? (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Metric</th>
                    <th className="text-right">Routing</th>
                    <th className="text-right">Fixed calling</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Total cost</td>
                    <td className="text-right font-semibold">
                      {money(b.routing.total_cost_paise)}
                    </td>
                    <td className="text-right">
                      {money(b.fixed_calling.total_cost_paise)}
                    </td>
                  </tr>
                  <tr>
                    <td>Verified resolutions</td>
                    <td className="text-right font-semibold">
                      {number(b.routing.verified_resolutions)}
                    </td>
                    <td className="text-right">
                      {number(b.fixed_calling.verified_resolutions)}
                    </td>
                  </tr>
                  <tr>
                    <td>Incorrect reminders</td>
                    <td className="text-right font-semibold">
                      {number(b.routing.reminders_to_already_paid)}
                    </td>
                    <td className="text-right">
                      {number(b.fixed_calling.reminders_to_already_paid)}
                    </td>
                  </tr>
                  <tr>
                    <td>Human review tasks</td>
                    <td className="text-right font-semibold">
                      {number(b.routing.human_tasks)}
                    </td>
                    <td className="text-right">
                      {number(b.fixed_calling.human_tasks)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : (
            <div className="state">
              <div>
                <h3 className="font-semibold">No benchmark results yet</h3>
                <p className="muted mt-2 text-sm">
                  Run a benchmark to compare both collection strategies.
                </p>
                <Button
                  variant="outline"
                  className="mt-4"
                  onClick={() => runBenchmark.mutate()}
                  disabled={runBenchmark.isPending}
                >
                  {runBenchmark.isPending ? "Running…" : "Run benchmark"}
                </Button>
              </div>
            </div>
          )}
        </section>
      </div>
      <section className="panel mt-5">
        <div className="panel-head">
          <div>
            <h2>Verified collections trend</h2>
            <p>Reconciled payment history</p>
          </div>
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
    </>
  );
}
