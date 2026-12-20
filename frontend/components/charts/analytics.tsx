"use client";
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
import { money, label } from "@/lib/format";
import type { Breakdown, Trend } from "@/types/api";
const colors = ["#14765d", "#84aa98", "#dbab53", "#cd7380", "#ccd5d3"];
const currency = (value: unknown) => money(Number(value));
const compact = (value: number) =>
  value >= 10000000
    ? "₹" + (value / 10000000).toFixed(1) + "L"
    : value >= 100000
      ? "₹" + Math.round(value / 100000) + "k"
      : "₹" + Math.round(value / 100);
export function VerificationTrend({ data }: { data: Trend }) {
  return (
    <div className="chart-body h-[234px]">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart
          data={data.points}
          margin={{ top: 9, right: 12, left: 0, bottom: 1 }}
        >
          <CartesianGrid
            stroke="#e8eceb"
            vertical={false}
            strokeDasharray="4 4"
          />
          <XAxis
            dataKey="date"
            tickFormatter={(v) =>
              new Date(v + "T00:00:00").toLocaleDateString("en-IN", {
                day: "numeric",
                month: "short",
              })
            }
            interval="preserveStartEnd"
            tick={{ fontSize: 11, fill: "#6c7877" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tickFormatter={compact}
            width={58}
            tick={{ fontSize: 11, fill: "#6c7877" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            formatter={currency}
            labelFormatter={(v) => String(v)}
            contentStyle={{
              fontSize: 12,
              borderRadius: 8,
              borderColor: "#dce7e0",
            }}
          />
          <Area
            type="monotone"
            dataKey="verified_paise"
            name="Verified recovered"
            stroke="#168567"
            strokeWidth={2.4}
            fill="#dcefe4"
            fillOpacity={0.75}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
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
            stroke="#e8eceb"
            vertical={false}
            strokeDasharray="4 4"
          />
          <YAxis
            tickFormatter={compact}
            width={55}
            tick={{ fontSize: 11, fill: "#6c7877" }}
            axisLine={false}
            tickLine={false}
          />
          <XAxis
            dataKey="name"
            tick={{ fontSize: 11, fill: "#6c7877" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip formatter={currency} />
          <Bar
            dataKey="Routing"
            fill="#14765d"
            radius={[5, 5, 0, 0]}
            isAnimationActive={false}
          />
          <Bar
            dataKey="Fixed calling"
            fill="#c8d5d1"
            radius={[5, 5, 0, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
export function ResolutionDonut({ data }: { data: Breakdown }) {
  const total = data.slices.reduce((sum, s) => sum + s.count, 0);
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
            >
              {data.slices.map((s, i) => (
                <Cell key={s.outcome} fill={colors[i % colors.length]} />
              ))}
            </Pie>
            <Tooltip formatter={(v) => String(v)} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
          <strong className="text-2xl tracking-tight">{total}</strong>
          <span className="muted text-[10px]">Dues</span>
        </div>
      </div>
      <ul className="min-w-[130px] flex-1 space-y-2">
        {data.slices.map((s, i) => (
          <li key={s.outcome} className="flex items-center gap-2 text-xs">
            <span
              className="rounded-sm w-2.5 h-2.5"
              style={{ background: colors[i % colors.length] }}
            />
            <span className="muted flex-1">{label(s.outcome)}</span>
            <strong>{s.count}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
