"use client";
import { useForm, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Play } from "lucide-react";
import { api } from "@/lib/api";
import { keys } from "@/lib/query-keys";
import { useAction } from "@/hooks/use-action";
import { money, label } from "@/lib/format";
import type { Policy } from "@/types/api";
import { Button } from "@/components/ui/button";
import { InteractiveHoverButton } from "@/components/ui/interactive-hover-button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  ErrorState,
  LoadingState,
  PageHeader,
} from "@/components/dashboard/primitives";
import { CostChart } from "@/components/charts/analytics";
const integer = z.number().int().min(0);
const schema = z.object({
  max_ptp_days: integer,
  max_instalment_parts: integer.min(1),
  min_amount_for_instalments_paise: integer,
  allow_discount_by_ai: z.boolean(),
  max_late_fee_waiver_paise: integer,
  max_deferral_days: integer,
  hold_on_open_high_priority_complaint: z.boolean(),
  auto_reconcile_exact_match: z.boolean(),
  auto_match_tolerance_paise: integer,
  always_human_request_types: z.array(z.string()),
  frequency_caps: z.object({
    calls_per_day: integer,
    calls_per_week: integer,
    messages_per_day: integer,
  }),
  channel_costs_paise: z.object({
    reminder: integer,
    voice_call: integer,
    human_review: integer,
  }),
});
const numberFields: { name: FieldPath<Policy>; label: string; min?: number }[] =
  [
    { name: "max_ptp_days", label: "Maximum promise days" },
    { name: "max_instalment_parts", label: "Maximum instalment parts", min: 1 },
    {
      name: "min_amount_for_instalments_paise",
      label: "Minimum instalment amount (paise)",
    },
    { name: "max_deferral_days", label: "Maximum deferral days" },
    {
      name: "max_late_fee_waiver_paise",
      label: "Maximum late fee waiver (paise)",
    },
    {
      name: "auto_match_tolerance_paise",
      label: "Auto-match tolerance (paise)",
    },
  ];
const capFields: { name: FieldPath<Policy>; label: string }[] = [
  { name: "frequency_caps.calls_per_day", label: "Calls per day" },
  { name: "frequency_caps.calls_per_week", label: "Calls per week" },
  { name: "frequency_caps.messages_per_day", label: "Messages per day" },
];
const costFields: { name: FieldPath<Policy>; label: string }[] = [
  { name: "channel_costs_paise.reminder", label: "Reminder (paise)" },
  { name: "channel_costs_paise.voice_call", label: "Voice call (paise)" },
  { name: "channel_costs_paise.human_review", label: "Human review (paise)" },
];
function PolicyForm({ policy }: { policy: Policy }) {
  const form = useForm<Policy>({
    resolver: zodResolver(schema),
    defaultValues: policy,
    values: policy,
    resetOptions: { keepDirtyValues: true },
  });
  const save = useAction((p: Policy) => api.savePolicy(p), "Policies saved");
  const humanTypes = [
    "refund",
    "cancellation",
    "scholarship_change",
    "dispute",
  ];
  const numeric = (field: {
    name: FieldPath<Policy>;
    label: string;
    min?: number;
  }) => (
    <label className="label" key={field.name}>
      {field.label}
      <Input
        type="number"
        min={field.min ?? 0}
        step="1"
        required
        {...form.register(field.name, { valueAsNumber: true })}
      />
      {form.getFieldState(field.name).error && (
        <span className="text-destructive text-xs">
          {form.getFieldState(field.name).error?.message}
        </span>
      )}
    </label>
  );
  return (
    <form
      onSubmit={form.handleSubmit((p) =>
        save.mutate(p, { onSuccess: (result) => form.reset(result) }),
      )}
      className="space-y-4"
    >
      <section className="panel p-5">
        <h2 className="font-semibold text-base mb-4">Collection rules</h2>
        <div className="form-grid">{numberFields.map(numeric)}</div>
        <div className="mt-5 space-y-3">
          <label className="flex gap-3 items-center">
            <input
              type="checkbox"
              {...form.register("auto_reconcile_exact_match")}
            />
            Automatically reconcile exact matches
          </label>
          <label className="flex gap-3 items-center">
            <input type="checkbox" {...form.register("allow_discount_by_ai")} />
            Allow AI discounts
          </label>
        </div>
      </section>
      <section className="panel p-5">
        <h2 className="font-semibold text-base mb-4">Education rules</h2>
        <label className="flex gap-3 items-center mb-4">
          <input
            type="checkbox"
            {...form.register("hold_on_open_high_priority_complaint")}
          />
          Hold collection on high-priority complaints
        </label>
        <p className="font-medium text-sm mb-3">Always require human review</p>
        <div className="grid sm:grid-cols-2 gap-3">
          {humanTypes.map((t) => (
            <label className="flex items-center gap-2" key={t}>
              <input
                type="checkbox"
                value={t}
                {...form.register("always_human_request_types")}
              />
              {label(t)}
            </label>
          ))}
        </div>
      </section>
      <section className="panel p-5">
        <h2 className="font-semibold text-base mb-4">
          Compliance frequency caps
        </h2>
        <div className="form-grid">{capFields.map(numeric)}</div>
      </section>
      <section className="panel p-5">
        <h2 className="font-semibold text-base mb-4">Channel costs</h2>
        <div className="form-grid">{costFields.map(numeric)}</div>
      </section>
      {save.isError && (
        <p role="alert" className="text-destructive">
          {save.error.message}
        </p>
      )}
      <div className="flex justify-end">
        <InteractiveHoverButton
          disabled={save.isPending || !form.formState.isDirty}
          type="submit"
          text={save.isPending ? "Saving…" : "Save policies"}
        />
      </div>
    </form>
  );
}
export default function PoliciesPage() {
  const policy = useQuery({ queryKey: keys.policies, queryFn: api.policies });
  const org = useQuery({ queryKey: keys.org, queryFn: () => api.org() });
  const benchmark = useQuery({
    queryKey: keys.benchmark,
    queryFn: api.benchmark,
  });
  const run = useAction(() => api.runBenchmark(), "Benchmark completed");
  const override = useAction(
    (active: boolean) => api.override(active),
    "Demo override updated",
  );
  const b = run.data || benchmark.data;
  return (
    <>
      <PageHeader
        title="Policies"
        description="Set collection permissions, compliance limits and channel costs."
      />
      <div className="chart-grid">
        <div>
          {policy.isPending ? (
            <LoadingState />
          ) : policy.isError ? (
            <ErrorState error={policy.error} retry={() => policy.refetch()} />
          ) : (
            <PolicyForm policy={policy.data} />
          )}
        </div>
        <div className="space-y-4">
          <section className="panel p-5">
            <h2 className="font-semibold text-base">Calling window</h2>
            <p className="muted text-xs mt-1">
              Organisation calling hours (IST)
            </p>
            {org.isPending ? (
              <LoadingState rows={1} />
            ) : (
              org.data && (
                <>
                  <div className="flex gap-3 items-center mt-4">
                    <Badge>{org.data.calling_window.start}</Badge>
                    <span className="muted">to</span>
                    <Badge>{org.data.calling_window.end}</Badge>
                  </div>
                  <div className="mt-5 rounded-lg border border-warning-border bg-warning-surface p-3">
                    <p className="flex items-center gap-2 font-semibold text-warning">
                      <AlertTriangle size={16} /> Demo override
                    </p>
                    <p className="text-xs text-warning mt-2">
                      Enable only for synthetic demo scenarios. Overrides are
                      audited.
                    </p>
                    <label className="flex gap-2 items-center mt-3">
                      <input
                        type="checkbox"
                        checked={org.data.demo_override_active}
                        disabled={override.isPending}
                        onChange={(e) => override.mutate(e.target.checked)}
                      />
                      Enable demo override
                    </label>
                  </div>
                </>
              )
            )}
          </section>
          <section className="panel">
            <div className="panel-head">
              <div>
                <h2>Routing benchmark</h2>
                <p>Compare policy routing with fixed calling</p>
              </div>
              <Button
                size="sm"
                onClick={() => run.mutate()}
                disabled={run.isPending}
              >
                <Play />
                {run.isPending ? "Running…" : "Run"}
              </Button>
            </div>
            {benchmark.isPending ? (
              <LoadingState />
            ) : benchmark.isError ? (
              <ErrorState
                error={benchmark.error}
                retry={() => benchmark.refetch()}
              />
            ) : b ? (
              <>
                <div className="px-5">
                  <Badge className="badge-amber">Simulated</Badge>
                </div>
                <CostChart
                  routing={b.routing.cost_per_verified_resolution_paise}
                  fixed={b.fixed_calling.cost_per_verified_resolution_paise}
                />
                <div className="px-5 pb-5 space-y-2 text-sm">
                  {(["routing", "fixed_calling"] as const).map((k) => (
                    <div className="flex justify-between border-t pt-3" key={k}>
                      <span>{label(k)} total cost</span>
                      <strong>{money(b[k].total_cost_paise)}</strong>
                    </div>
                  ))}
                  <div className="flex justify-between border-t pt-3">
                    <span>Reminders to already paid</span>
                    <strong>
                      {b.routing.reminders_to_already_paid} vs{" "}
                      {b.fixed_calling.reminders_to_already_paid}
                    </strong>
                  </div>
                </div>
              </>
            ) : (
              <p className="muted p-5">
                Run a benchmark to see comparison metrics.
              </p>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
