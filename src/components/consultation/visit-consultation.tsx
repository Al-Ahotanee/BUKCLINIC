"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, FlaskConical, Loader2, Pill, Plus, Printer, Search, Send, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { ageOf } from "@/lib/patients-types";
import { EMPTY_ITEM, type ConsultationRecord, type RxItem } from "@/lib/records-types";
import { LAB_TEST_GROUPS, type ConsultationData, type DiagnosisItem, type Icd10 } from "@/lib/consultation-types";
import { bmi, bmiCategory, vitalFlags, type Visit } from "@/lib/visits-types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DocumentsTab } from "./clinic-documents";
import { NursingNotes } from "@/components/visits/nursing-notes";
import { PrescriptionDialog } from "./prescription-sheet";
import { LabReportDialog } from "@/components/lab/lab-report";

/** Doctor's consultation for one clinic visit: notes, ICD-10 diagnosis, prescription, lab requests. */
export function VisitConsultation({ visit, onOpenChange, onDone }: { visit: Visit | null; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  return (
    <Sheet open={!!visit} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-3xl">
        {visit && <Form key={visit.id} visit={visit} onOpenChange={onOpenChange} onDone={onDone} />}
      </SheetContent>
    </Sheet>
  );
}

const NOTE_FIELDS: Array<{ key: keyof ConsultationRecord; label: string; rows: number }> = [
  { key: "chief_complaint", label: "Presenting complaint", rows: 2 },
  { key: "history", label: "History of presenting illness", rows: 3 },
  { key: "examination", label: "Examination findings", rows: 3 },
  { key: "treatment_plan", label: "Assessment & treatment plan", rows: 3 },
  { key: "advice", label: "Advice to patient", rows: 2 },
];

function Form({ visit, onOpenChange, onDone }: { visit: Visit; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  const [data, setData] = useState<ConsultationData | null>(null);
  const [record, setRecord] = useState<ConsultationRecord | null>(null);
  const [dx, setDx] = useState<DiagnosisItem[]>([]);
  const [items, setItems] = useState<RxItem[]>([]);
  const [formulary, setFormulary] = useState<Array<{ id: number; name: string; in_stock: boolean }>>([]);
  useEffect(() => {
    api<{ drugs: Array<{ id: number; name: string; in_stock: boolean }> }>("/api/pharmacy/drugs").then((r) => r.ok && setFormulary(r.data.drugs));
  }, []);
  const [rxNote, setRxNote] = useState("");
  const [busy, setBusy] = useState<"save" | "send" | "finish" | null>(null);
  const [error, setError] = useState("");
  const [printRx, setPrintRx] = useState(false);

  const hydrate = useCallback((d: ConsultationData, keepDraft = false) => {
    setData(d);
    if (!keepDraft) {
      setRecord(d.record);
      setDx(d.diagnoses);
      setItems(d.prescription?.items.length ? d.prescription.items : [{ ...EMPTY_ITEM }]);
      setRxNote(d.prescription?.instructions ?? "");
    }
  }, []);

  useEffect(() => {
    (async () => {
      if (["registered", "triage", "waiting_doctor"].includes(visit.status)) {
        const s = await api(`/api/visits/${visit.id}`, { method: "PATCH", body: { action: "start_consultation" } });
        if (!s.ok) return setError(s.error);
        onDone();
      }
      const r = await api<ConsultationData>(`/api/consultation/${visit.id}`);
      if (r.ok) hydrate(r.data);
      else setError(r.error);
    })();
  }, []);

  async function save(mode: "save" | "finish") {
    if (!record) return;
    setBusy(mode);
    const r = await api<{ status: string; consultation: ConsultationData }>(`/api/consultation/${visit.id}`, {
      method: "PUT",
      body: { record, diagnoses: dx, prescription: { items: items.filter((i) => i.drug.trim()), instructions: rxNote }, finish: mode === "finish" },
    });
    setBusy(null);
    if (!r.ok) return toast.error(r.error);
    hydrate(r.data.consultation, true);
    onDone();
    toast.success(mode === "finish" ? "Consultation finished" : "Draft saved");
    if (mode === "finish") onOpenChange(false);
  }

  async function sendRx() {
    if (!record) return;
    setBusy("send");
    const r = await api<{ consultation: ConsultationData }>(`/api/consultation/${visit.id}`, {
      method: "PUT",
      body: { record, diagnoses: dx, prescription: { items: items.filter((i) => i.drug.trim()), instructions: rxNote }, send_prescription: true },
    });
    setBusy(null);
    if (!r.ok) return toast.error(r.error);
    hydrate(r.data.consultation, true);
    onDone();
    toast.success("Prescription sent to the pharmacy");
  }

  if (error) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
        <SheetHeader className="sr-only"><SheetTitle>Consultation</SheetTitle><SheetDescription>Error</SheetDescription></SheetHeader>
        <AlertTriangle className="h-8 w-8 text-destructive" />
        <p className="text-sm">{error}</p>
        <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
      </div>
    );
  }
  if (!data || !record) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <SheetHeader className="sr-only"><SheetTitle>Consultation</SheetTitle><SheetDescription>Loading</SheetDescription></SheetHeader>
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  const p = data.patient;
  const t = data.triage;
  const flags = t ? vitalFlags(t) : [];
  const sent = !!data.prescription?.sent_at;

  return (
    <>
      <SheetHeader className="border-b p-4">
        <SheetTitle>{p.name}</SheetTitle>
        <SheetDescription>
          {p.patient_no}{p.date_of_birth ? ` · ${ageOf(p.date_of_birth)}` : ""}{p.sex ? ` · ${p.sex}` : ""}{p.blood_group ? ` · ${p.blood_group}` : ""}{p.genotype ? ` · ${p.genotype}` : ""} · Queue {visit.queue_no ?? "-"}
        </SheetDescription>
        {p.allergies && <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-destructive"><AlertTriangle className="h-3.5 w-3.5" /> Allergies: {p.allergies}</p>}
        {p.chronic_conditions && <p className="text-xs text-muted-foreground">Chronic conditions: {p.chronic_conditions}</p>}
        {t && (
          <p className="mt-1 text-xs text-muted-foreground">
            Vitals: {t.bp_systolic != null && `BP ${t.bp_systolic}/${t.bp_diastolic} · `}{t.temperature != null && `Temp ${t.temperature}°C · `}{t.pulse != null && `Pulse ${t.pulse} · `}{t.spo2 != null && `SpO₂ ${t.spo2}% · `}{bmi(t.weight, t.height) != null && `BMI ${bmi(t.weight, t.height)} (${bmiCategory(bmi(t.weight, t.height))})`}
            {flags.length > 0 && <span className="ml-1 font-semibold text-amber-600 dark:text-amber-400">⚠ {flags.join(", ")}</span>}
          </p>
        )}
      </SheetHeader>

      <Tabs defaultValue="notes" className="flex min-h-0 flex-1 flex-col">
        {/* UAT finding F-06: six tabs need six columns; shrink-0 + z-10 keep the strip above the scrolling content. */}
        <TabsList className="relative z-10 mx-4 mt-3 grid shrink-0 grid-cols-6">
          <TabsTrigger value="notes">Notes</TabsTrigger>
          <TabsTrigger value="dx">Diagnosis{dx.length ? ` (${dx.length})` : ""}</TabsTrigger>
          <TabsTrigger value="rx">Rx{sent ? " ✓" : ""}</TabsTrigger>
          <TabsTrigger value="labs">Labs{data.labs.length ? ` (${data.labs.length})` : ""}</TabsTrigger>
          <TabsTrigger value="nursing">Nursing</TabsTrigger>
          <TabsTrigger value="docs">Docs</TabsTrigger>
        </TabsList>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <TabsContent value="notes" className="mt-0 space-y-4">
            {NOTE_FIELDS.map((f) => (
              <div key={f.key} className="space-y-1.5">
                <Label htmlFor={`n-${f.key}`}>{f.label}</Label>
                <Textarea id={`n-${f.key}`} rows={f.rows} value={String(record[f.key] ?? "")} onChange={(e) => setRecord({ ...record, [f.key]: e.target.value })} />
              </div>
            ))}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="n-fu">Follow-up date</Label>
                <Input id="n-fu" type="date" value={record.follow_up_date ?? ""} onChange={(e) => setRecord({ ...record, follow_up_date: e.target.value || null })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="n-allergies">Allergies (for this record)</Label>
                <Input id="n-allergies" value={record.allergies} onChange={(e) => setRecord({ ...record, allergies: e.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="n-private">Private notes <span className="font-normal text-muted-foreground">(never shown to the patient)</span></Label>
              <Textarea id="n-private" rows={2} value={record.private_notes} onChange={(e) => setRecord({ ...record, private_notes: e.target.value })} />
            </div>
          </TabsContent>

          <TabsContent value="dx" className="mt-0"><DiagnosisTab dx={dx} setDx={setDx} /></TabsContent>

          <TabsContent value="nursing" className="mt-0"><NursingNotes visitId={data.visit.id} canAdd={false} /></TabsContent>

          <TabsContent value="rx" className="mt-0 space-y-3">
            {sent && <p className="rounded-lg bg-emerald-600/10 p-3 text-sm text-emerald-700 dark:text-emerald-300">Prescription {data.prescription?.rx_no} was sent to the pharmacy{data.prescription?.dispensed_at ? " and has been dispensed." : "."}</p>}
            <datalist id="rx-formulary">{formulary.map((d) => <option key={d.id} value={d.name}>{d.in_stock ? "in stock" : "out of stock"}</option>)}</datalist>
            {items.map((it, i) => (
              <div key={i} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-6">
                <Input className="sm:col-span-2" list="rx-formulary" placeholder="Drug" value={it.drug} disabled={sent} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, drug: e.target.value } : x)))} />
                <Input placeholder="Dose" value={it.dosage} disabled={sent} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, dosage: e.target.value } : x)))} />
                <Input placeholder="Frequency" value={it.frequency} disabled={sent} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, frequency: e.target.value } : x)))} />
                <Input placeholder="Duration" value={it.duration} disabled={sent} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, duration: e.target.value } : x)))} />
                <Button type="button" variant="ghost" size="icon" disabled={sent} aria-label="Remove medicine" onClick={() => setItems(items.length > 1 ? items.filter((_, j) => j !== i) : [{ ...EMPTY_ITEM }])}><Trash2 className="h-4 w-4" /></Button>
                <Input className="sm:col-span-6" placeholder="Instructions (e.g. after meals)" value={it.instructions} disabled={sent} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, instructions: e.target.value } : x)))} />
              </div>
            ))}
            {!sent && <Button type="button" variant="outline" size="sm" onClick={() => setItems([...items, { ...EMPTY_ITEM }])}><Plus className="mr-1 h-4 w-4" /> Add medicine</Button>}
            <div className="space-y-1.5">
              <Label htmlFor="rx-note">General instructions</Label>
              <Textarea id="rx-note" rows={2} value={rxNote} disabled={sent} onChange={(e) => setRxNote(e.target.value)} />
            </div>
            <div className="flex flex-wrap gap-2">
              {!sent && (
                <Button type="button" onClick={sendRx} disabled={!!busy}>{busy === "send" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Pill className="mr-2 h-4 w-4" />}Send prescription to pharmacy</Button>
              )}
              {data.prescription && (
                <Button type="button" variant="outline" onClick={() => setPrintRx(true)}><Printer className="mr-2 h-4 w-4" />View / print prescription</Button>
              )}
            </div>
            {!sent && data.prescription && <p className="text-xs text-muted-foreground">Save the draft first so the printed form shows your latest changes.</p>}
            <PrescriptionDialog appointmentId={null} visitId={visit.id} open={printRx} onOpenChange={setPrintRx} />
          </TabsContent>

          <TabsContent value="docs" className="mt-0"><DocumentsTab visitId={visit.id} /></TabsContent>

          <TabsContent value="labs" className="mt-0"><LabsTab visitId={visit.id} data={data} reload={async () => { const r = await api<ConsultationData>(`/api/consultation/${visit.id}`); if (r.ok) hydrate(r.data, true); onDone(); }} /></TabsContent>
        </div>
      </Tabs>

      <SheetFooter className="flex-row gap-2 border-t p-4">
        <Button variant="outline" className="flex-1" disabled={!!busy} onClick={() => save("save")}>{busy === "save" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save draft</Button>
        <Button className="flex-1" disabled={!!busy} onClick={() => save("finish")}>{busy === "finish" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Finish consultation</Button>
      </SheetFooter>
    </>
  );
}

function DiagnosisTab({ dx, setDx }: { dx: DiagnosisItem[]; setDx: (d: DiagnosisItem[]) => void }) {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<Icd10[]>([]);
  const seq = useRef(0);
  useEffect(() => {
    if (q.trim().length < 2) return;
    const my = ++seq.current;
    const t = setTimeout(() => api<{ codes: Icd10[] }>(`/api/icd10?q=${encodeURIComponent(q)}`).then((r) => my === seq.current && setRes(r.ok ? r.data.codes : [])), 200);
    return () => clearTimeout(t);
  }, [q]);
  const add = (d: { icd10_code: string | null; description: string }) => {
    if (dx.some((x) => x.description === d.description)) return;
    setDx([...dx, { ...d, dx_type: dx.length ? "secondary" : "primary" }]);
    setQ(""); setRes([]);
  };
  const shown = q.trim().length < 2 ? [] : res;
  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search ICD-10: code or name (e.g. malaria, J06, hypertension)" className="h-10 pl-9" aria-label="Search diagnoses" />
      </div>
      {shown.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {shown.map((c) => (
            <li key={c.code}>
              <button type="button" className="flex w-full items-center justify-between gap-3 p-2.5 text-left text-sm hover:bg-accent" onClick={() => add({ icd10_code: c.code, description: c.description })}>
                <span><span className="font-mono text-xs font-semibold text-primary">{c.code}</span> {c.description}</span>
                <Plus className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.trim().length >= 2 && (
        <Button type="button" variant="outline" size="sm" onClick={() => add({ icd10_code: null, description: q.trim() })}>Use “{q.trim()}” as free-text diagnosis</Button>
      )}
      {dx.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No diagnosis yet. The first one added is the primary diagnosis.</p>
      ) : (
        <ul className="space-y-2">
          {dx.map((d, i) => (
            <li key={d.description} className="flex items-center gap-3 rounded-lg border p-3">
              <Badge variant={i === 0 ? "default" : "secondary"} className="shrink-0">{i === 0 ? "Primary" : "Secondary"}</Badge>
              <span className="min-w-0 flex-1 text-sm">{d.icd10_code && <span className="mr-1.5 font-mono text-xs font-semibold text-primary">{d.icd10_code}</span>}{d.description}</span>
              <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={`Remove ${d.description}`} onClick={() => setDx(dx.filter((x) => x !== d))}><X className="h-4 w-4" /></Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const FLAG_CLS = { normal: "text-emerald-600", high: "text-amber-600", low: "text-amber-600", critical: "text-destructive" } as const;

function LabsTab({ visitId, data, reload }: { visitId: number; data: ConsultationData; reload: () => Promise<void> }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [urgent, setUrgent] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const active = new Set(data.labs.map((l) => l.test_name));

  async function request() {
    setBusy(true);
    const r = await api(`/api/consultation/${visitId}/labs`, { method: "POST", body: { tests: picked.map((n) => ({ test_name: n, priority: urgent ? "urgent" : "routine", clinical_note: note })) } });
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    toast.success("Laboratory request sent");
    setPicked([]); setNote("");
    await reload();
  }
  async function cancel(id: number) {
    const r = await api(`/api/consultation/${visitId}/labs?id=${id}`, { method: "DELETE" });
    if (!r.ok) return toast.error(r.error);
    await reload();
  }

  return (
    <div className="space-y-4">
      {data.labs.length > 0 && (
        <div className="space-y-2">
          {data.labs.some((l) => l.status === "completed") && (
            <div className="flex justify-end">
              <Button type="button" variant="outline" size="sm" onClick={() => setReportOpen(true)}>
                <Printer className="mr-1.5 h-3.5 w-3.5" /> Print lab report
              </Button>
            </div>
          )}
          <ul className="space-y-2">
          {data.labs.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
              <FlaskConical className="h-4 w-4 text-primary" />
              <span className="min-w-0 flex-1">
                <span className="font-medium">{l.test_name}</span>{l.priority === "urgent" && <Badge variant="outline" className="ml-2 border-amber-500/50 text-amber-700 dark:text-amber-300">Urgent</Badge>}
                {l.status === "completed" && (
                  <span className="mt-0.5 block text-xs">
                    <span className={l.flag ? FLAG_CLS[l.flag] : ""}>{l.result_value} {l.unit}{l.flag ? ` (${l.flag})` : ""}</span>
                    {l.reference_range && <span className="text-muted-foreground"> · ref {l.reference_range}</span>}
                    {l.result_text && <span className="block text-muted-foreground">{l.result_text}</span>}
                  </span>
                )}
              </span>
              <Badge variant="secondary" className="capitalize">{l.status}</Badge>
              {l.status === "requested" && <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={`Cancel ${l.test_name}`} onClick={() => cancel(l.id)}><X className="h-4 w-4" /></Button>}
            </li>
          ))}
          </ul>
        </div>
      )}
      <div className="space-y-3 rounded-xl border p-4">
        <p className="text-sm font-semibold">Request tests</p>
        {Object.entries(LAB_TEST_GROUPS).map(([group, tests]) => (
          <div key={group}>
            <p className="mb-1.5 text-xs font-semibold text-muted-foreground">{group}</p>
            <div className="flex flex-wrap gap-2">
              {tests.map((n) => {
                const on = picked.includes(n);
                const done = active.has(n);
                return (
                  <button key={n} type="button" disabled={done} onClick={() => setPicked(on ? picked.filter((x) => x !== n) : [...picked, n])}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${done ? "cursor-not-allowed opacity-40" : on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent"}`}>{n}</button>
                );
              })}
            </div>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" /> Urgent</label>
          <Input className="min-w-48 flex-1" placeholder="Clinical note for the laboratory (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          <Button type="button" onClick={request} disabled={busy || picked.length === 0}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Send request ({picked.length})</Button>
        </div>
      </div>
      <LabReportDialog visitId={reportOpen ? visitId : null} onOpenChange={setReportOpen} />
    </div>
  );
}
