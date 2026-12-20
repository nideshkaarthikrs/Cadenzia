"use client";
import { useQuery } from "@tanstack/react-query";
import {
  CircleDollarSign,
  FileCheck2,
  Play,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { api } from "@/lib/api";
import { keys } from "@/lib/query-keys";
import { money, number } from "@/lib/format";
import { useAction } from "@/hooks/use-action";
import {
  ErrorState,
  KpiCard,
  LoadingState,
  PageHeader,
} from "@/components/dashboard/primitives";
import { CostChart } from "@/components/charts/analytics";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

function savings(routing: number, fixed: number) {
  return fixed > 0 ? Math.round((1 - routing / fixed) * 100) : null;
}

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
  const saved = comparison
    ? savings(comparison.routing, comparison.fixed)
    : null;
  const overviewSavings = d
    ? savings(
        d.cost_per_verified_resolution_paise.routing,
        d.cost_per_verified_resolution_paise.fixed_calling,
      )
    : null;

  return (
    <>
      <PageHeader
        title="Analytics"
        description="Measure the impact of verification, channel routing, and automation."
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => {
                overview.refetch();
                benchmark.refetch();
              }}
            >
              <RefreshCw /> Refresh
            </Button>
            <Button
              onClick={() => runBenchmark.mutate()}
              disabled={runBenchmark.isPending}
            >
              <Play />
              {runBenchmark.isPending ? "Running…" : "Run benchmark"}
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
      ) : d ? (
        <>
          <div className="flex items-center gap-2 mb-3 text-xs muted">
            <span className="w-2 h-2 rounded-full bg-emerald-600" />
            Operational impact {d.is_seeded_data && <Badge>Demo data</Badge>}
            <span className="ml-auto">Updates every 5s</span>
          </div>
          <div className="kpi-grid">
            <KpiCard
              title="Cost per resolution"
              value={d.cost_per_verified_resolution_paise.routing}
              currency
              icon={<CircleDollarSign size={16} />}
              delta={
                overviewSavings !== null && overviewSavings > 0
                  ? overviewSavings + "% saved"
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
              description="Automatically matched claims"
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
      ) : null}
      <div className="chart-grid mt-5">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Routing efficiency</h2>
              <p>Cost per verified resolution</p>
            </div>
            {saved !== null && (
              <Badge className={saved >= 0 ? "badge-green" : "badge-amber"}>
                {saved >= 0 ? saved + "% saved" : Math.abs(saved) + "% higher"}
              </Badge>
            )}
          </div>
          {comparison ? (
            <>
              <div className="flex flex-wrap gap-4 px-5 pb-1 text-xs muted">
                <span className="flex items-center gap-2">
                  <span className="w-2 h-2 bg-primary rounded-sm" /> Routing
                </span>
                <span className="flex items-center gap-2">
                  <span className="w-2 h-2 bg-[#c8d5d1] rounded-sm" /> Fixed
                  calling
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
                  <Play />{" "}
                  {runBenchmark.isPending ? "Running…" : "Run benchmark"}
                </Button>
              </div>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
