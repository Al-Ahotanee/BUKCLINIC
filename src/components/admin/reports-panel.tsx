"use client";

import { useEffect, useState } from "react";
import { Activity, BanknoteArrowUp, ClipboardList, CreditCard, Download, FlaskConical, Landmark, Loader2, Pill, Receipt, Siren, UserPlus, Users, Wallet } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { api, addDaysISO, formatDatePlain, todayISO } from "@/lib/api";
import type { Count, ReportData, RevenueData } from "@/lib/reports-types";
import { naira } from "@/lib/billing-types";
import { CATEGORY_LABEL, type PatientCategory } from "@/lib/patients-types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState, StatCard } from "@/components/dashboard/stat-card";

const PRESETS = [
  { label: "Last 7 days", days: 7 },
  { label: "Last 30 days", days: 30 },
  { label: "Last 90 days", days: 90 },
] as const;

const TYPE_LABEL: Record<string, string> = { walk_in: "Walk-in", appointment: "Appointment", follow_up: "Follow-up", emergency: "Emergency" };
const pretty = (s: string) => CATEGORY_LABEL[s as PatientCategory] ?? TYPE_LABEL[s] ?? s.charAt(0).toUpperCase() + s.slice(1);

type Kind = "activity" | "revenue";

/** Admin reports: clinic activity (visits, diagnoses, workload) or revenue (payments by method and day, outstanding). */
export function ReportsPanel() {
  const [kind, setKind] = useState<Kind>("activity");
  const [to, setTo] = useState(todayISO());
  const [from, setFrom] = useState(addDaysISO(todayISO(), -29));
  const [res, setRes] = useState<{ key: string; data?: ReportData; error?: string } | null>(null);
  const [rev, setRev] = useState<{ key: string; data?: RevenueData; error?: string } | null>(null);
  const key = `${kind}|${from}|${to}`;

  useEffect(() => {
    let live = true;
    if (kind === "activity") {
      api<ReportData>(`/api/admin/reports?from=${from}&to=${to}`).then((r) => {
        if (live) setRes(r.ok ? { key, data: r.data } : { key, error: r.error });
      });
    } else {
      api<RevenueData>(`/api/admin/reports?report=revenue&from=${from}&to=${to}`).then((r) => {
        if (live) setRev(r.ok ? { key, data: r.data } : { key, error: r.error });
      });
    }
    return () => {
      live = false;
    };
  }, [kind, from, to, key]);

  const loading = kind === "activity" ? !res || res.key !== key : !rev || rev.key !== key;
  const data = !loading && res?.key === key ? res?.data : undefined;
  const revenue = !loading && rev?.key === key ? rev?.data : undefined;
  const error = kind === "activity" ? (!loading ? res?.error : undefined) : (!loading ? rev?.error : undefined);
  const csv = (report: string) => `/api/admin/reports?format=csv&report=${report}&from=${from}&to=${to}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4">
        <div className="space-y-1.5"><Label htmlFor="rp-from">From</Label><Input id="rp-from" type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} className="w-40" /></div>
        <div className="space-y-1.5"><Label htmlFor="rp-to">To</Label><Input id="rp-to" type="date" value={to} min={from} max={todayISO()} onChange={(e) => e.target.value && setTo(e.target.value)} className="w-40" /></div>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <Button key={p.days} type="button" variant="outline" size="sm" onClick={() => { setTo(todayISO()); setFrom(addDaysISO(todayISO(), -(p.days - 1))); }}>{p.label}</Button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Tabs value={kind} onValueChange={(v) => setKind(v as Kind)}>
            <TabsList>
              <TabsTrigger value="activity">Clinic activity</TabsTrigger>
              <TabsTrigger value="revenue">Revenue</TabsTrigger>
            </TabsList>
          </Tabs>
          <Button asChild variant="outline" size="sm">
            <a href={csv(kind === "activity" ? "visits" : "revenue")} download><Download className="mr-1.5 h-3.5 w-3.5" /> {kind === "activity" ? "Visit list (CSV)" : "Revenue (CSV)"}</a>
          </Button>
        </div>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
      {loading && !error && <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>}

      {data && (
        <>
          <p className="text-sm text-muted-foreground">{formatDatePlain(data.from)} – {formatDatePlain(data.to)}</p>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard icon={ClipboardList} label="Clinic visits" value={data.totals.visits} />
            <StatCard icon={Users} label="Different patients" value={data.totals.patients} tone="neutral" />
            <StatCard icon={UserPlus} label="New registrations" value={data.totals.new_registrations} tone="neutral" />
            <StatCard icon={Siren} label="Emergencies" value={data.totals.emergencies} tone="red" />
            <StatCard icon={Activity} label="Completed visits" value={data.totals.completed} />
            <StatCard icon={FlaskConical} label="Lab tests requested" value={data.totals.lab_tests} tone="neutral" />
            <StatCard icon={Pill} label="Prescriptions sent" value={data.totals.prescriptions_sent} tone="neutral" />
            <StatCard icon={Pill} label="Prescriptions dispensed" value={data.totals.prescriptions_dispensed} />
          </div>

          <Card>
            <CardHeader className="flex-row items-start justify-between gap-2">
              <div><CardTitle className="text-base">Visits per day</CardTitle><CardDescription>Excludes cancelled visits.</CardDescription></div>
              <Button asChild variant="ghost" size="sm"><a href={csv("per_day")} download><Download className="mr-1.5 h-3.5 w-3.5" /> CSV</a></Button>
            </CardHeader>
            <CardContent className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.per_day}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="oklch(0.596 0.125 213 / 18%)" />
                  <XAxis dataKey="date" tickLine={false} axisLine={false} fontSize={11} tickFormatter={(d: string) => d.slice(5)} minTickGap={16} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={11} width={28} />
                  <RTooltip cursor={{ fill: "oklch(0.596 0.125 213 / 10%)" }} contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                  <Bar dataKey="visits" name="Visits" fill="#0E8FAE" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="flex-row items-start justify-between gap-2">
                <div><CardTitle className="text-base">Top diagnoses</CardTitle><CardDescription>Most frequent in this period.</CardDescription></div>
                <Button asChild variant="ghost" size="sm"><a href={csv("diagnoses")} download><Download className="mr-1.5 h-3.5 w-3.5" /> CSV</a></Button>
              </CardHeader>
              <CardContent>
                {data.top_diagnoses.length === 0 ? <EmptyState icon={ClipboardList} title="No diagnoses recorded" /> : (
                  <Bars items={data.top_diagnoses.map((d) => ({ label: d.code ? `${d.description} (${d.code})` : d.description, n: d.n }))} />
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex-row items-start justify-between gap-2">
                <div><CardTitle className="text-base">Doctor workload</CardTitle><CardDescription>Visits assigned to each doctor.</CardDescription></div>
                <Button asChild variant="ghost" size="sm"><a href={csv("workload")} download><Download className="mr-1.5 h-3.5 w-3.5" /> CSV</a></Button>
              </CardHeader>
              <CardContent>
                {data.doctor_workload.length === 0 ? <EmptyState icon={Users} title="No consultations yet" /> : (
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs uppercase text-muted-foreground"><tr><th className="pb-2">Doctor</th><th className="pb-2 text-right">Visits</th><th className="pb-2 text-right">Completed</th></tr></thead>
                    <tbody>{data.doctor_workload.map((d) => <tr key={d.doctor} className="border-t"><td className="py-2">{d.doctor}</td><td className="py-2 text-right font-semibold">{d.visits}</td><td className="py-2 text-right">{d.completed}</td></tr>)}</tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <Breakdown title="Patient category" items={data.by_category} />
            <Breakdown title="Gender" items={data.by_sex} />
            <Breakdown title="Visit type" items={data.by_type} />
          </div>
          <Card>
            <CardHeader><CardTitle className="text-base">Average waiting times</CardTitle><CardDescription>Check-in to triage, triage to doctor, and check-in to completion.</CardDescription></CardHeader>
            <CardContent>
              <div className="grid grid-cols-3 gap-3 text-center">
                <WaitStat label="Check-in → Triage" value={data.wait_times.triage_min} n={data.wait_times.triage_n} />
                <WaitStat label="Triage → Doctor" value={data.wait_times.doctor_min} n={data.wait_times.doctor_n} />
                <WaitStat label="Check-in → Completed" value={data.wait_times.total_min} n={data.wait_times.total_n} />
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Most requested lab tests</CardTitle></CardHeader>
            <CardContent>{data.top_labs.length === 0 ? <EmptyState icon={FlaskConical} title="No lab requests" /> : <Bars items={data.top_labs} />}</CardContent>
          </Card>
        </>
      )}

      {revenue && (
        <>
          <p className="text-sm text-muted-foreground">{formatDatePlain(revenue.from)} – {formatDatePlain(revenue.to)}</p>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard icon={Wallet} label="Collected" value={naira(revenue.totals.collected)} />
            <StatCard icon={Receipt} label="Payments taken" value={revenue.totals.payments} tone="neutral" />
            <StatCard icon={BanknoteArrowUp} label="Invoiced" value={naira(revenue.totals.invoiced)} tone="neutral" />
            <StatCard icon={Landmark} label="Outstanding now" value={naira(revenue.outstanding.amount)} tone="red" />
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <MethodCard title="Cash" icon={Wallet} amount={revenue.totals.cash} collected={revenue.totals.collected} />
            <MethodCard title="POS" icon={CreditCard} amount={revenue.totals.pos} collected={revenue.totals.collected} />
            <MethodCard title="Bank transfer" icon={Landmark} amount={revenue.totals.transfer} collected={revenue.totals.collected} />
          </div>

          <Card>
            <CardHeader className="flex-row items-start justify-between gap-2">
              <div><CardTitle className="text-base">Collected per day</CardTitle><CardDescription>Payments received, stacked by method.</CardDescription></div>
              <Button asChild variant="ghost" size="sm"><a href={csv("revenue")} download><Download className="mr-1.5 h-3.5 w-3.5" /> CSV</a></Button>
            </CardHeader>
            <CardContent className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={revenue.per_day}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="oklch(0.596 0.125 213 / 18%)" />
                  <XAxis dataKey="date" tickLine={false} axisLine={false} fontSize={11} tickFormatter={(d: string) => d.slice(5)} minTickGap={16} />
                  <YAxis tickLine={false} axisLine={false} fontSize={11} width={48} tickFormatter={(v: number) => "₦" + (v >= 1000 ? `${Math.round(v / 1000)}k` : v)} />
                  <RTooltip cursor={{ fill: "oklch(0.596 0.125 213 / 10%)" }} contentStyle={{ borderRadius: 12, fontSize: 12 }} formatter={(v: number | string) => naira(Number(v))} />
                  <Bar dataKey="cash" name="Cash" stackId="rev" fill="#0E8FAE" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="pos" name="POS" stackId="rev" fill="#0A5C73" />
                  <Bar dataKey="transfer" name="Transfer" stackId="rev" fill="#7BC5D4" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Invoicing summary</CardTitle><CardDescription>Invoices raised in this period, plus the current balance picture.</CardDescription></CardHeader>
            <CardContent>
              <table className="w-full text-sm">
                <tbody>
                  <tr className="border-b"><td className="py-2">Invoices raised</td><td className="py-2 text-right font-semibold">{revenue.totals.invoices}</td></tr>
                  <tr className="border-b"><td className="py-2">Invoiced (after discount)</td><td className="py-2 text-right font-semibold tabular-nums">{naira(revenue.totals.invoiced)}</td></tr>
                  <tr className="border-b"><td className="py-2">Discounts given</td><td className="py-2 text-right tabular-nums">{naira(revenue.totals.discounts)}</td></tr>
                  <tr className="border-b"><td className="py-2">Invoices waived</td><td className="py-2 text-right font-semibold">{revenue.totals.waived}</td></tr>
                  <tr><td className="py-2">Currently outstanding ({revenue.outstanding.invoices} open / part-paid)</td><td className="py-2 text-right font-semibold tabular-nums">{naira(revenue.outstanding.amount)}</td></tr>
                </tbody>
              </table>
              <p className="mt-3 text-xs text-muted-foreground">Prices are placeholders until the administrator sets the clinic tariff in Billing &gt; Price list. Refunds are not supported: an invoice with payments can be waived (with a reason) but not voided.</p>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

function WaitStat({ label, value, n }: { label: string; value: number | null; n: number }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-2xl font-bold tabular-nums">{value != null ? `${value} min` : "—"}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{label}</p>
      <p className="text-[11px] text-muted-foreground">{n} visit{n === 1 ? "" : "s"} measured</p>
    </div>
  );
}

function MethodCard({ title, icon: Icon, amount, collected }: { title: string; icon: React.ComponentType<{ className?: string }>; amount: number; collected: number }) {
  const pct = collected > 0 ? Math.round((amount / collected) * 100) : 0;
  return (
    <Card>
      <CardHeader className="flex-row items-center gap-2"><Icon className="h-4 w-4 text-primary" /><CardTitle className="text-sm font-semibold">{title}</CardTitle></CardHeader>
      <CardContent>
        <p className="text-xl font-bold tabular-nums">{naira(amount)}</p>
        <p className="text-xs text-muted-foreground">{pct}% of collected</p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true"><div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
      </CardContent>
    </Card>
  );
}

function Breakdown({ title, items }: { title: string; items: Count[] }) {
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">{title}</CardTitle></CardHeader>
      <CardContent>{items.length === 0 ? <p className="text-sm text-muted-foreground">No data.</p> : <Bars items={items.map((i) => ({ label: pretty(i.label), n: i.n }))} />}</CardContent>
    </Card>
  );
}

/** Horizontal proportional bars (accessible: the numbers are text, the bar is decoration). */
function Bars({ items }: { items: Count[] }) {
  const max = Math.max(1, ...items.map((i) => i.n));
  return (
    <ul className="space-y-2.5">
      {items.map((i) => (
        <li key={i.label}>
          <div className="flex justify-between gap-3 text-sm"><span className="min-w-0 truncate">{i.label}</span><span className="shrink-0 font-semibold">{i.n}</span></div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true"><div className="h-full rounded-full bg-primary" style={{ width: `${(i.n / max) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}
