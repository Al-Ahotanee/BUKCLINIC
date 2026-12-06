"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarClock, FileBadge2, FlaskConical, HeartPulse, Loader2, Pill, Plus, Printer, Syringe, Trash2 } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { api, formatDatePlain, todayISO } from "@/lib/api";
import { ageOf, fullName } from "@/lib/patients-types";
import { COMMON_VACCINES, type ChartLab, type ChartVisit, type PatientChartData } from "@/lib/chart-types";
import { bmi, bmiCategory } from "@/lib/visits-types";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/dashboard/stat-card";
import { DocumentDialog } from "@/components/consultation/clinic-documents";
import { PrescriptionDialog } from "@/components/consultation/prescription-sheet";
import { ChartSummaryDialog } from "./chart-summary";
import { LabReportDialog } from "@/components/lab/lab-report";

const TYPE_LABEL: Record<string, string> = { walk_in: "Walk-in", appointment: "Appointment", follow_up: "Follow-up", emergency: "Emergency" };
const FLAG_CLS = { normal: "text-emerald-600 dark:text-emerald-400", high: "text-amber-600 dark:text-amber-400", low: "text-amber-600 dark:text-amber-400", critical: "font-bold text-destructive" } as const;

function stamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric" }).format(d);
}

/**
 * The patient's medical record. `mode="staff"` loads any patient by id (doctor / nurse / admin);
 * `mode="patient"` loads the signed-in patient's own record (no clinician-only text, completed labs only).
 */
export function PatientChart({ mode, patientId }: { mode: "staff" | "patient"; patientId?: number }) {
  const [data, setData] = useState<PatientChartData | null>(null);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const [doc, setDoc] = useState<{ kind: "certificate" | "referral"; id: number } | null>(null);
  const [rxVisit, setRxVisit] = useState<number | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [labVisit, setLabVisit] = useState<number | null>(null);

  const url = mode === "patient" ? "/api/patients/me/chart" : `/api/patients/${patientId}/chart`;
  useEffect(() => {
    let live = true;
    api<PatientChartData>(url).then((r) => {
      if (!live) return;
      if (r.ok) { setData(r.data); setError(""); } else setError(r.error);
    });
    return () => { live = false; };
  }, [url, tick]);

  if (error) return <p className="py-8 text-center text-sm text-destructive">{error}</p>;
  if (!data) return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;

  const canImmunize = mode === "staff";
  const p = data.patient;
  return (
    <div className="space-y-4">
      {mode === "patient" && (
        <div className="rounded-2xl border bg-gradient-to-br from-primary/10 via-card to-card p-5">
          <h2 className="text-xl font-bold tracking-tight">{fullName(p)}</h2>
          <p className="text-sm text-muted-foreground"><span className="font-mono">{p.patient_no}</span>{p.date_of_birth ? ` · ${ageOf(p.date_of_birth)}` : ""}{p.blood_group ? ` · ${p.blood_group}` : ""}{p.genotype ? ` · ${p.genotype}` : ""}</p>
        </div>
      )}
      <Tabs defaultValue="summary">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <TabsList className="h-auto w-full flex-wrap justify-start gap-1">
            <TabsTrigger value="summary">Summary</TabsTrigger>
            <TabsTrigger value="visits">Visits ({data.visits.length})</TabsTrigger>
            <TabsTrigger value="vitals">Vitals</TabsTrigger>
            <TabsTrigger value="labs">Lab results</TabsTrigger>
            <TabsTrigger value="meds">Medicines</TabsTrigger>
            <TabsTrigger value="vaccines">Vaccines ({data.immunizations.length})</TabsTrigger>
            <TabsTrigger value="docs">Documents ({data.documents.length})</TabsTrigger>
          </TabsList>
          <Button size="sm" variant="outline" className="shrink-0" onClick={() => setSummaryOpen(true)}>
            <Printer className="mr-1.5 h-3.5 w-3.5" /> Print summary
          </Button>
        </div>

        <TabsContent value="summary" className="mt-4"><Summary data={data} /></TabsContent>
        <TabsContent value="visits" className="mt-4"><Visits visits={data.visits} staff={mode === "staff"} onRx={setRxVisit} onLabReport={setLabVisit} /></TabsContent>
        <TabsContent value="vitals" className="mt-4"><Vitals visits={data.visits} /></TabsContent>
        <TabsContent value="labs" className="mt-4"><Labs visits={data.visits} /></TabsContent>
        <TabsContent value="meds" className="mt-4"><Medicines visits={data.visits} onRx={setRxVisit} /></TabsContent>
        <TabsContent value="vaccines" className="mt-4"><Vaccines data={data} canEdit={canImmunize} onChanged={() => setTick((t) => t + 1)} /></TabsContent>
        <TabsContent value="docs" className="mt-4">
          {data.documents.length === 0 ? (
            <EmptyState icon={FileBadge2} title="No documents yet" desc="Medical certificates and referral letters issued by the doctor appear here." />
          ) : (
            <ul className="space-y-2">
              {data.documents.map((d) => (
                <li key={`${d.kind}-${d.id}`} className="flex items-center gap-3 rounded-lg border p-3 text-sm">
                  <FileBadge2 className="h-4 w-4 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1"><span className="font-medium">{d.title}</span><span className="block text-xs text-muted-foreground">{d.no} · {stamp(d.issued_at)}</span></span>
                  <Button variant="outline" size="sm" onClick={() => setDoc({ kind: d.kind, id: d.id })}><Printer className="mr-1.5 h-3.5 w-3.5" /> View / print</Button>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
      </Tabs>
      <DocumentDialog target={doc} onOpenChange={(v) => !v && setDoc(null)} />
      <PrescriptionDialog appointmentId={null} visitId={rxVisit} open={rxVisit !== null} onOpenChange={(v) => !v && setRxVisit(null)} />
      <ChartSummaryDialog data={data} open={summaryOpen} onOpenChange={setSummaryOpen} />
      <LabReportDialog visitId={labVisit} onOpenChange={(v) => !v && setLabVisit(null)} />
    </div>
  );
}

/* ------------------------------ Summary ------------------------------ */
function Summary({ data }: { data: PatientChartData }) {
  const p = data.patient;
  const latestVitals = data.visits.find((v) => v.vitals && Object.values(v.vitals).some((x) => x != null));
  const lastDx = data.visits.flatMap((v) => v.diagnoses.filter((d) => d.dx_type === "primary").map((d) => ({ ...d, date: v.visit_date }))).slice(0, 5);
  const followUps = data.visits.filter((v) => v.follow_up_date && v.follow_up_date >= todayISO());
  const vit = latestVitals?.vitals;
  const b = vit ? bmi(vit.weight, vit.height) : null;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className={`rounded-xl border p-4 ${p.allergies ? "border-destructive/40 bg-destructive/5" : ""}`}>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{p.allergies && <AlertTriangle className="h-3.5 w-3.5 text-destructive" />} Allergies</p>
          <p className={`mt-1 text-sm font-medium ${p.allergies ? "text-destructive" : ""}`}>{p.allergies || "None reported"}</p>
        </div>
        <div className="rounded-xl border p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Chronic conditions</p>
          <p className="mt-1 text-sm font-medium">{p.chronic_conditions || "None reported"}</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Fact label="Blood group" value={p.blood_group} />
        <Fact label="Genotype" value={p.genotype} />
        <Fact label="Visits on record" value={String(data.visits.length)} />
        <Fact label="Last visit" value={data.visits[0] ? formatDatePlain(data.visits[0].visit_date) : null} />
      </div>
      {vit && latestVitals && (
        <div className="rounded-xl border p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Latest vitals · {formatDatePlain(latestVitals.visit_date)}</p>
          <p className="mt-1 text-sm">
            {[vit.bp_systolic != null && `BP ${vit.bp_systolic}/${vit.bp_diastolic}`, vit.temperature != null && `Temp ${vit.temperature}°C`, vit.pulse != null && `Pulse ${vit.pulse}`, vit.spo2 != null && `SpO₂ ${vit.spo2}%`, vit.weight != null && `${vit.weight} kg`, b != null && `BMI ${b} (${bmiCategory(b)})`].filter(Boolean).join(" · ")}
          </p>
        </div>
      )}
      {followUps.length > 0 && (
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold"><CalendarClock className="h-4 w-4 text-primary" /> Follow-up due</p>
          {followUps.map((v) => <p key={v.id} className="mt-1 text-sm">{formatDatePlain(v.follow_up_date!)}{v.diagnoses[0] ? ` · ${v.diagnoses[0].description}` : ""}</p>)}
        </div>
      )}
      <div className="rounded-xl border p-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Recent diagnoses</p>
        {lastDx.length === 0 ? <p className="mt-1 text-sm text-muted-foreground">No diagnoses recorded yet.</p> : (
          <ul className="mt-2 space-y-1.5 text-sm">
            {lastDx.map((d, i) => <li key={i} className="flex justify-between gap-3"><span>{d.icd10_code && <span className="mr-1.5 font-mono text-xs font-semibold text-primary">{d.icd10_code}</span>}{d.description}</span><span className="shrink-0 text-xs text-muted-foreground">{formatDatePlain(d.date)}</span></li>)}
          </ul>
        )}
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string | null }) {
  return <div className="rounded-xl border p-3"><p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p><p className="mt-0.5 font-semibold">{value || "—"}</p></div>;
}

/* ------------------------------ Visits ------------------------------ */
function Visits({ visits, staff, onRx, onLabReport }: { visits: ChartVisit[]; staff: boolean; onRx: (id: number) => void; onLabReport: (id: number) => void }) {
  if (visits.length === 0) return <EmptyState icon={HeartPulse} title="No visits yet" desc="Clinic visits will appear here as a timeline." />;
  return (
    <Accordion type="multiple" className="space-y-2">
      {visits.map((v) => {
        const primary = v.diagnoses[0]?.description;
        return (
          <AccordionItem key={v.id} value={String(v.id)} className="rounded-xl border px-4">
            <AccordionTrigger className="py-3 hover:no-underline">
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-left">
                <span className="font-semibold">{formatDatePlain(v.visit_date)}</span>
                <Badge variant="secondary" className="rounded-full text-[10px]">{TYPE_LABEL[v.type] ?? v.type}</Badge>
                <span className="min-w-0 truncate text-sm text-muted-foreground">{primary ?? v.complaint ?? "—"}</span>
              </span>
            </AccordionTrigger>
            <AccordionContent className="space-y-3 pb-4 text-sm">
              {v.doctor_name && <p className="text-xs text-muted-foreground">Seen by {v.doctor_name} · status {v.status.replace(/_/g, " ")}</p>}
              {v.complaint && <Block label="Presenting complaint" text={v.complaint} />}
              {v.vitals && (
                <Block label="Vitals" text={[v.vitals.bp_systolic != null && `BP ${v.vitals.bp_systolic}/${v.vitals.bp_diastolic}`, v.vitals.temperature != null && `Temp ${v.vitals.temperature}°C`, v.vitals.pulse != null && `Pulse ${v.vitals.pulse}`, v.vitals.resp_rate != null && `RR ${v.vitals.resp_rate}`, v.vitals.spo2 != null && `SpO₂ ${v.vitals.spo2}%`, v.vitals.weight != null && `${v.vitals.weight} kg`].filter(Boolean).join(" · ")} />
              )}
              {staff && v.history && <Block label="History" text={v.history} />}
              {staff && v.examination && <Block label="Examination" text={v.examination} />}
              {v.diagnoses.length > 0 && <Block label="Diagnosis" text={v.diagnoses.map((d) => (d.icd10_code ? `${d.description} (${d.icd10_code})` : d.description)).join("; ")} />}
              {v.treatment_plan && <Block label="Treatment plan" text={v.treatment_plan} />}
              {v.advice && <Block label="Advice" text={v.advice} />}
              {v.prescription && v.prescription.items.length > 0 && (
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Prescription {v.prescription.rx_no}{v.prescription.dispensed ? " · dispensed" : ""}</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5">{v.prescription.items.map((it, i) => <li key={i}>{it.drug}{[it.dosage, it.frequency, it.duration].filter(Boolean).length ? ` — ${[it.dosage, it.frequency, it.duration].filter(Boolean).join(", ")}` : ""}</li>)}</ul>
                  <Button variant="outline" size="sm" className="mt-2" onClick={() => onRx(v.id)}><Printer className="mr-1.5 h-3.5 w-3.5" /> View / print</Button>
                </div>
              )}
              {v.labs.length > 0 && (
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Laboratory</p>
                  <ul className="mt-1 space-y-0.5">{v.labs.map((l) => <li key={l.id}>{l.test_name}: {l.status === "completed" ? <LabValue l={l} /> : <span className="text-muted-foreground capitalize">{l.status}</span>}</li>)}</ul>
                  <Button variant="outline" size="sm" className="mt-2" onClick={() => onLabReport(v.id)}><Printer className="mr-1.5 h-3.5 w-3.5" /> Lab report</Button>
                </div>
              )}
              {v.follow_up_date && <p className="font-medium text-primary">Follow-up: {formatDatePlain(v.follow_up_date)}</p>}
            </AccordionContent>
          </AccordionItem>
        );
      })}
    </Accordion>
  );
}

function Block({ label, text }: { label: string; text: string }) {
  return <div><p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p><p className="mt-0.5 whitespace-pre-wrap">{text}</p></div>;
}

function LabValue({ l }: { l: ChartLab }) {
  return <span className={l.flag ? FLAG_CLS[l.flag] : ""}>{l.result_value}{l.unit ? ` ${l.unit}` : ""}{l.flag && l.flag !== "normal" ? ` (${l.flag})` : ""}</span>;
}

/* ------------------------------ Vitals ------------------------------ */
const METRICS = {
  weight: { label: "Weight (kg)", lines: [{ key: "weight", name: "Weight", color: "#0E8FAE" }] },
  bp: { label: "Blood pressure", lines: [{ key: "sys", name: "Systolic", color: "#DC2626" }, { key: "dia", name: "Diastolic", color: "#D97706" }] },
  temp: { label: "Temperature (°C)", lines: [{ key: "temp", name: "Temperature", color: "#D97706" }] },
  pulse: { label: "Pulse (bpm)", lines: [{ key: "pulse", name: "Pulse", color: "#0E8FAE" }] },
  spo2: { label: "SpO₂ (%)", lines: [{ key: "spo2", name: "SpO₂", color: "#0A5C73" }] },
} as const;

function Vitals({ visits }: { visits: ChartVisit[] }) {
  const [metric, setMetric] = useState<keyof typeof METRICS>("weight");
  const rows = useMemo(
    () =>
      visits
        .filter((v) => v.vitals)
        .map((v) => ({ date: v.visit_date, weight: v.vitals!.weight, sys: v.vitals!.bp_systolic, dia: v.vitals!.bp_diastolic, temp: v.vitals!.temperature, pulse: v.vitals!.pulse, spo2: v.vitals!.spo2, height: v.vitals!.height }))
        .reverse(),
    [visits]
  );
  if (rows.length === 0) return <EmptyState icon={HeartPulse} title="No vitals recorded" desc="Vitals taken at triage will be charted here." />;
  const m = METRICS[metric];
  const plotted = rows.filter((r) => m.lines.some((l) => r[l.key as keyof typeof r] != null));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(Object.keys(METRICS) as Array<keyof typeof METRICS>).map((k) => (
          <button key={k} type="button" onClick={() => setMetric(k)} className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${metric === k ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent"}`}>{METRICS[k].label}</button>
        ))}
      </div>
      <div className="h-64 rounded-xl border p-3">
        {plotted.length < 2 ? (
          <p className="flex h-full items-center justify-center text-center text-sm text-muted-foreground">A trend line appears after at least two visits with this measurement.</p>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={plotted}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="oklch(0.596 0.125 213 / 18%)" />
              <XAxis dataKey="date" tickLine={false} axisLine={false} fontSize={11} tickFormatter={(d: string) => d.slice(5)} />
              <YAxis tickLine={false} axisLine={false} fontSize={11} width={36} domain={["auto", "auto"]} />
              <RTooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
              {m.lines.map((l) => <Line key={l.key} type="monotone" dataKey={l.key} name={l.name} stroke={l.color} strokeWidth={2} dot={{ r: 3 }} connectNulls />)}
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[480px] text-left text-sm">
          <thead className="bg-muted/50 text-xs uppercase text-muted-foreground"><tr><th className="p-2">Date</th><th className="p-2">BP</th><th className="p-2">Temp</th><th className="p-2">Pulse</th><th className="p-2">SpO₂</th><th className="p-2">Weight</th><th className="p-2">BMI</th></tr></thead>
          <tbody>
            {[...rows].reverse().map((r) => {
              const b = bmi(r.weight, r.height);
              return <tr key={r.date + (r.weight ?? "")} className="border-t"><td className="p-2">{formatDatePlain(r.date)}</td><td className="p-2">{r.sys != null ? `${r.sys}/${r.dia}` : "—"}</td><td className="p-2">{r.temp ?? "—"}</td><td className="p-2">{r.pulse ?? "—"}</td><td className="p-2">{r.spo2 ?? "—"}</td><td className="p-2">{r.weight ?? "—"}</td><td className="p-2">{b ?? "—"}</td></tr>;
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ------------------------------ Labs / medicines ------------------------------ */
function Labs({ visits }: { visits: ChartVisit[] }) {
  const all = visits.flatMap((v) => v.labs.map((l) => ({ ...l, date: v.visit_date })));
  if (all.length === 0) return <EmptyState icon={FlaskConical} title="No laboratory results" desc="Results appear here once the laboratory completes the test." />;
  return (
    <ul className="space-y-2">
      {all.map((l) => (
        <li key={l.id} className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
          <FlaskConical className="h-4 w-4 shrink-0 text-primary" />
          <span className="min-w-0 flex-1">
            <span className="font-medium">{l.test_name}</span>
            <span className="block text-xs text-muted-foreground">{formatDatePlain(l.date)}{l.reference_range ? ` · reference ${l.reference_range}` : ""}</span>
            {l.result_text && <span className="block text-xs">{l.result_text}</span>}
          </span>
          {l.status === "completed" ? <span className="text-right text-sm"><LabValue l={l} /></span> : <Badge variant="secondary" className="capitalize">{l.status}</Badge>}
        </li>
      ))}
    </ul>
  );
}

function Medicines({ visits, onRx }: { visits: ChartVisit[]; onRx: (id: number) => void }) {
  const withRx = visits.filter((v) => v.prescription && v.prescription.items.length);
  if (withRx.length === 0) return <EmptyState icon={Pill} title="No prescriptions" desc="Medicines prescribed at the clinic will be listed here." />;
  return (
    <div className="space-y-3">
      {withRx.map((v) => (
        <div key={v.id} className="rounded-xl border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">{formatDatePlain(v.visit_date)} <span className="ml-1 font-mono text-xs font-normal text-muted-foreground">{v.prescription!.rx_no}</span></p>
            <Button variant="outline" size="sm" onClick={() => onRx(v.id)}><Printer className="mr-1.5 h-3.5 w-3.5" /> View / print</Button>
          </div>
          <ul className="mt-2 space-y-1 text-sm">
            {v.prescription!.items.map((it, i) => <li key={i}><span className="font-medium">{it.drug}</span><span className="text-muted-foreground"> — {[it.dosage, it.frequency, it.duration].filter(Boolean).join(", ") || "as directed"}</span></li>)}
          </ul>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------ Vaccines ------------------------------ */
function Vaccines({ data, canEdit, onChanged }: { data: PatientChartData; canEdit: boolean; onChanged: () => void }) {
  const [form, setForm] = useState({ vaccine: "", dose: "", date_given: todayISO(), batch_no: "", next_due: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  async function add() {
    setBusy(true);
    const r = await api(`/api/patients/${data.patient.id}/immunizations`, { method: "POST", body: form });
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    toast.success("Vaccination recorded");
    setForm({ vaccine: "", dose: "", date_given: todayISO(), batch_no: "", next_due: "", notes: "" });
    onChanged();
  }
  async function remove(id: number) {
    const r = await api(`/api/patients/${data.patient.id}/immunizations?entry=${id}`, { method: "DELETE" });
    if (!r.ok) return toast.error(r.error);
    onChanged();
  }

  return (
    <div className="space-y-4">
      {data.immunizations.length === 0 ? (
        <EmptyState icon={Syringe} title="No vaccinations recorded" desc={canEdit ? "Record the first vaccination below." : "Vaccinations given at the clinic appear here."} />
      ) : (
        <ul className="space-y-2">
          {data.immunizations.map((i) => (
            <li key={i.id} className="flex items-center gap-3 rounded-lg border p-3 text-sm">
              <Syringe className="h-4 w-4 shrink-0 text-primary" />
              <span className="min-w-0 flex-1">
                <span className="font-medium">{i.vaccine}{i.dose ? ` · ${i.dose}` : ""}</span>
                <span className="block text-xs text-muted-foreground">{formatDatePlain(i.date_given)}{i.batch_no ? ` · batch ${i.batch_no}` : ""}{i.next_due ? ` · next due ${formatDatePlain(i.next_due)}` : ""}{i.given_by_name ? ` · ${i.given_by_name}` : ""}</span>
                {i.notes && <span className="block text-xs">{i.notes}</span>}
              </span>
              {canEdit && <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Remove ${i.vaccine}`} onClick={() => remove(i.id)}><Trash2 className="h-4 w-4" /></Button>}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <div className="space-y-3 rounded-xl border p-4">
          <p className="text-sm font-semibold">Record a vaccination</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="vx-name">Vaccine</Label><Input id="vx-name" list="vx-list" value={form.vaccine} onChange={set("vaccine")} placeholder="e.g. Hepatitis B" /><datalist id="vx-list">{COMMON_VACCINES.map((v) => <option key={v} value={v} />)}</datalist></div>
            <div className="space-y-1.5"><Label htmlFor="vx-dose">Dose</Label><Input id="vx-dose" value={form.dose} onChange={set("dose")} placeholder="e.g. Dose 2" /></div>
            <div className="space-y-1.5"><Label htmlFor="vx-date">Date given</Label><Input id="vx-date" type="date" value={form.date_given} max={todayISO()} onChange={set("date_given")} /></div>
            <div className="space-y-1.5"><Label htmlFor="vx-next">Next due (optional)</Label><Input id="vx-next" type="date" value={form.next_due} onChange={set("next_due")} /></div>
            <div className="space-y-1.5"><Label htmlFor="vx-batch">Batch no.</Label><Input id="vx-batch" value={form.batch_no} onChange={set("batch_no")} /></div>
            <div className="space-y-1.5"><Label htmlFor="vx-notes">Notes</Label><Input id="vx-notes" value={form.notes} onChange={set("notes")} /></div>
          </div>
          <Button type="button" onClick={add} disabled={busy || !form.vaccine.trim()}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}Save vaccination</Button>
        </div>
      )}
    </div>
  );
}
