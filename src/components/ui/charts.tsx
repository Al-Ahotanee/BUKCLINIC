"use client";

import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** Shared enterprise palette (clinic teal family first, then neutrals). */
export const CHART_COLORS = {
  primary: "#0E8FAE",
  deep: "#0A5C73",
  light: "#7BC5D4",
  slate: "#64748B",
  amber: "#D97706",
  red: "#DC2626",
  green: "#059669",
  violet: "#7C3AED",
} as const;

export const CHART_PALETTE = [CHART_COLORS.primary, CHART_COLORS.deep, CHART_COLORS.light, CHART_COLORS.slate, CHART_COLORS.amber, CHART_COLORS.violet, CHART_COLORS.green, CHART_COLORS.red];

export type ChartSeries = { key: string; name: string; color?: string };

type Formatter = (v: number) => string;

/** Formal tooltip: bordered card, colour dots, right-aligned tabular values. */
function FormalTooltip({ active, payload, label, format }: { active?: boolean; payload?: Array<{ dataKey?: string | number; name?: string | number; value?: number | string; color?: string }>; label?: string | number; format?: Formatter }) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="min-w-44 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      <p className="mb-1.5 font-semibold text-foreground">{label}</p>
      <ul className="space-y-1">
        {payload.map((p, i) => (
          <li key={`${p.dataKey}-${i}`} className="flex items-center justify-between gap-5">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: p.color }} aria-hidden />
              {p.name}
            </span>
            <span className="font-semibold tabular-nums text-foreground">{format ? format(Number(p.value ?? 0)) : Number(p.value ?? 0).toLocaleString()}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Card chrome shared by every chart: icon, title, description, action (e.g. CSV). */
export function ChartCard({
  title,
  description,
  icon,
  action,
  children,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  icon?: IconDefinition;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={className}>
      <CardHeader className="flex-row items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          {icon && (
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <FontAwesomeIcon icon={icon} className="text-xs" />
            </span>
          )}
          <div>
            <CardTitle className="text-base">{title}</CardTitle>
            {description && <CardDescription>{description}</CardDescription>}
          </div>
        </div>
        {action}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** Formal vertical bar chart (single or grouped series) with axes, gridlines, legend and formatted tooltips. */
export function FormalBarChart({
  data,
  xKey,
  series,
  stacked,
  format,
  xTick,
  yTick,
  height = 260,
  legend,
}: {
  data: Array<Record<string, unknown>>;
  xKey: string;
  series: ChartSeries[];
  stacked?: boolean;
  format?: Formatter;
  xTick?: (v: string) => string;
  yTick?: (v: number) => string;
  height?: number;
  legend?: boolean;
}) {
  const showLegend = legend ?? series.length > 1;
  return (
    <div style={{ height }} role="img" aria-label={`${series.map((s) => s.name).join(" / ")} chart`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" strokeOpacity={0.6} />
          <XAxis
            dataKey={xKey}
            tickLine={false}
            axisLine={{ stroke: "var(--border)" }}
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            tickFormatter={xTick as never}
            minTickGap={12}
            padding={{ left: 4, right: 4 }}
          />
          <YAxis
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            width={44}
            tickFormatter={yTick as never}
          />
          <Tooltip content={<FormalTooltip format={format} />} cursor={{ fill: "var(--muted)", opacity: 0.4 }} />
          {showLegend && (
            <Legend
              verticalAlign="top"
              align="left"
              height={30}
              iconType="circle"
              iconSize={9}
              wrapperStyle={{ fontSize: 12, paddingBottom: 8 }}
              formatter={(v) => <span style={{ color: "var(--muted-foreground)" }}>{v}</span>}
            />
          )}
          {series.map((s, i) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.name}
              stackId={stacked ? "stack" : undefined}
              fill={s.color ?? CHART_PALETTE[i % CHART_PALETTE.length]}
              radius={stacked && i < series.length - 1 ? [0, 0, 0, 0] : [4, 4, 0, 0]}
              maxBarSize={42}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Formal donut chart with a side legend listing each slice with its value and
 * share — the numbers stay readable even when slices are thin.
 */
export function FormalDonut({
  data,
  format,
  height = 220,
  centerLabel,
  centerValue,
}: {
  data: Array<{ name: string; value: number; color?: string }>;
  format?: Formatter;
  height?: number;
  centerLabel?: string;
  centerValue?: string;
}) {
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:gap-6">
      <div className="relative shrink-0" style={{ height, width: height }} role="img" aria-label={`Breakdown: ${data.map((d) => `${d.name} ${d.value}`).join(", ")}`}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Tooltip content={<FormalTooltip format={format} />} />
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius="62%"
              outerRadius="92%"
              paddingAngle={2}
              strokeWidth={2}
              stroke="var(--card)"
            >
              {data.map((d, i) => (
                <Cell key={d.name} fill={d.color ?? CHART_PALETTE[i % CHART_PALETTE.length]} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        {(centerValue || centerLabel) && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            {centerValue && <span className="text-2xl font-bold tabular-nums text-foreground">{centerValue}</span>}
            {centerLabel && <span className="max-w-24 text-[11px] leading-tight text-muted-foreground">{centerLabel}</span>}
          </div>
        )}
      </div>
      <ul className="w-full min-w-0 flex-1 space-y-1.5">
        {data.map((d, i) => (
          <li key={d.name} className="flex items-center justify-between gap-3 text-sm">
            <span className="flex min-w-0 items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: d.color ?? CHART_PALETTE[i % CHART_PALETTE.length] }} aria-hidden />
              <span className="truncate">{d.name}</span>
            </span>
            <span className="shrink-0 tabular-nums">
              <span className="font-semibold text-foreground">{format ? format(d.value) : d.value.toLocaleString()}</span>
              <span className="ml-1.5 text-xs text-muted-foreground">{total > 0 ? Math.round((d.value / total) * 100) : 0}%</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
