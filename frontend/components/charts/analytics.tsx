"use client";
import { useState } from "react";
import {
  AreaChart,
  Area,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { money, label, date } from "@/lib/format";
import type { Breakdown, Outcome, Trend } from "@/types/api";
const outcomeColors: Record<Outcome, string> = {
  verified_paid: "var(--success)",
  plan_agreed: "var(--chart-2)",
  in_review: "var(--chart-3)",
  escalated: "var(--chart-4)",
  open: "var(--chart-5)",
};
const ranges = [7, 14, 30] as const;
const tooltipStyle = {
  backgroundColor: "var(--popover)",
  borderColor: "var(--border)",
  color: "var(--foreground)",
  fontSize: 12,
  borderRadius: 10,
};
const tooltipText = { color: "var(--foreground)" };
const currency = (value: unknown) => money(Number(value));
const compact = (value: number) =>
  value >= 10000000
    ? "₹" + (value / 10000000).toFixed(1) + "L"
    : value >= 100000
      ? "₹" + Math.round(value / 100000) + "k"
      : "₹" + Math.round(value / 100);
export function VerificationTrend({ data }: { data: Trend }) {
  const [range, setRange] = useState<(typeof ranges)[number]>(30);
  const lastDate = data.points.at(-1)?.date;
  const cutoff = new Date((lastDate ?? "") + "T00:00:00Z");
  cutoff.setUTCDate(cutoff.getUTCDate() - (range - 1));
  const points = data.points.filter(
    (point) => new Date(point.date + "T00:00:00Z") >= cutoff,
  );
  return (
    <div>
      <div className="chart-range-toolbar">
        <p className="muted text-xs" aria-live="polite">
          {points.length > 0
            ? date(points[0].date) + " – " + date(points[points.length - 1].date)
            : "No data for this period"}
        </p>
        <div
          className="chart-range-switch"
          role="group"
          aria-label="Collection trend period"
          data-range={range}
        >
          {ranges.map((days) => (
            <button
              key={days}
              type="button"
              aria-pressed={range === days}
              aria-label={"Last " + days + " days"}
              onClick={() => setRange(days)}
            >
              {days}d
            </button>
          ))}
        </div>
      </div>
      <div key={range} className="chart-body trend-plot h-[234px]">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <AreaChart
            data={points}
            margin={{ top: 9, right: 12, left: 0, bottom: 1 }}
          >
            <CartesianGrid
              stroke="var(--border)"
              vertical={false}
              strokeDasharray="4 4"
            />
            <XAxis
              dataKey="date"
              tickFormatter={(v) =>
                new Date(v + "T00:00:00Z").toLocaleDateString("en-IN", {
                  timeZone: "Asia/Kolkata",
                  day: "numeric",
                  month: "short",
                })
              }
              interval="preserveStartEnd"
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tickFormatter={compact}
              width={58}
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              formatter={currency}
              labelFormatter={(v) => date(String(v))}
              contentStyle={tooltipStyle}
              itemStyle={tooltipText}
              labelStyle={tooltipText}
              cursor={{ stroke: "var(--primary)", strokeDasharray: "3 3" }}
            />
            <Area
              type="monotone"
              dataKey="verified_paise"
              name="Verified recovered"
              stroke="var(--chart-1)"
              strokeWidth={2.4}
              fill="var(--chart-1)"
              fillOpacity={0.14}
              activeDot={{
                r: 4,
                stroke: "var(--card)",
                strokeWidth: 2,
                fill: "var(--primary)",
              }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
export function CostChart({
  routing,
  fixed,
}: {
  routing: number;
  fixed: number;
}) {
  return (
    <div className="chart-body h-[220px]">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart
          data={[
            {
              name: "Per verified resolution",
              Routing: routing,
              "Fixed calling": fixed,
            },
          ]}
          margin={{ top: 10, left: 0, right: 15, bottom: 5 }}
          barSize={56}
        >
          <CartesianGrid
            stroke="var(--border)"
            vertical={false}
            strokeDasharray="4 4"
          />
          <YAxis
            tickFormatter={compact}
            width={55}
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            axisLine={false}
            tickLine={false}
          />
          <XAxis
            dataKey="name"
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            formatter={currency}
            contentStyle={tooltipStyle}
            itemStyle={tooltipText}
            labelStyle={tooltipText}
            cursor={{ fill: "var(--surface-hover)" }}
          />
          <Bar
            dataKey="Routing"
            fill="var(--chart-1)"
            radius={[5, 5, 0, 0]}
            isAnimationActive={false}
          />
          <Bar
            dataKey="Fixed calling"
            fill="var(--chart-baseline)"
            radius={[5, 5, 0, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
export function ResolutionDonut({ data }: { data: Breakdown }) {
  const [selected, setSelected] = useState<Outcome | null>(null);
  const [hovered, setHovered] = useState<Outcome | null>(null);
  const total = data.slices.reduce((sum, s) => sum + s.count, 0);
  const active = data.slices.find(
    (slice) => slice.outcome === (hovered ?? selected),
  );
  function toggleOutcome(outcome: Outcome) {
    setHovered(null);
    setSelected((current) => (current === outcome ? null : outcome));
  }
  return (
    <div className="flex flex-wrap items-center justify-center gap-3 p-4 pt-0">
      <div className="relative w-[158px] h-[158px] shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data.slices}
              dataKey="count"
              nameKey="outcome"
              innerRadius={52}
              outerRadius={73}
              paddingAngle={2}
              stroke="none"
              isAnimationActive={false}
              onMouseEnter={(_, index) =>
                setHovered(data.slices[index]?.outcome ?? null)
              }
              onMouseLeave={() => setHovered(null)}
              onClick={(_, index) => {
                const outcome = data.slices[index]?.outcome;
                if (outcome) toggleOutcome(outcome);
              }}
            >
              {data.slices.map((s) => (
                <Cell
                  key={s.outcome}
                  fill={outcomeColors[s.outcome]}
                  opacity={!active || active.outcome === s.outcome ? 1 : 0.25}
                  className="resolution-sector"
                />
              ))}
            </Pie>
            <Tooltip
              formatter={(v) => String(v)}
              contentStyle={tooltipStyle}
              itemStyle={tooltipText}
              labelStyle={tooltipText}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
          <strong className="text-2xl tracking-tight">
            {active?.count ?? total}
          </strong>
          <span className="muted text-[11px] max-w-[94px]">
            {active ? label(active.outcome) : "Total dues"}
          </span>
        </div>
      </div>
      <ul className="min-w-[130px] flex-1">
        {data.slices.map((s) => (
          <li key={s.outcome}>
            <button
              type="button"
              className="resolution-legend-row"
              aria-pressed={selected === s.outcome}
              aria-label={label(s.outcome) + ", " + s.count + " dues"}
              data-active={active?.outcome === s.outcome}
              onClick={() => toggleOutcome(s.outcome)}
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse") setHovered(s.outcome);
              }}
              onPointerLeave={() => setHovered(null)}
            >
              <span
                className="resolution-legend-swatch"
                style={{ background: outcomeColors[s.outcome] }}
              />
              <span className="flex-1 text-left">{label(s.outcome)}</span>
              <strong>{s.count}</strong>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
