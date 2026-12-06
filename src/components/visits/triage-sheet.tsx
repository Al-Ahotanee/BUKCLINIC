"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { ageOf } from "@/lib/patients-types";
import { PRIORITY_LABEL, bmi, bmiCategory, vitalFlags, type Triage, type Visit, type VisitPriority } from "@/lib/visits-types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";

type NumKey = "bp_systolic" | "bp_diastolic" | "temperature" | "pulse" | "resp_rate" | "spo2" | "weight" | "height" | "pain_score";
type Form = Record<NumKey | "notes", string>;
const EMPTY: Form = { bp_systolic: "", bp_diastolic: "", temperature: "", pulse: "", resp_rate: "", spo2: "", weight: "", height: "", pain_score: "", notes: "" };

const FIELDS: Array<{ key: NumKey; label: string; unit: string; step?: string }> = [
  { key: "bp_systolic", label: "BP systolic", unit: "mmHg" },
  { key: "bp_diastolic", label: "BP diastolic", unit: "mmHg" },
  { key: "temperature", label: "Temperature", unit: "°C", step: "0.1" },
  { key: "pulse", label: "Pulse", unit: "bpm" },
  { key: "resp_rate", label: "Respiratory rate", unit: "/min" },
  { key: "spo2", label: "SpO₂", unit: "%" },
  { key: "weight", label: "Weight", unit: "kg", step: "0.1" },
  { key: "height", label: "Height", unit: "cm", step: "0.1" },
  { key: "pain_score", label: "Pain score", unit: "0–10" },
];

const num = (s: string) => (s === "" ? null : Number(s));

/** Nurse triage: record vital signs (BMI is calculated), flag abnormal values, set priority, send to doctor. */
export function TriageSheet({ visit, onOpenChange, onDone }: { visit: Visit | null; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  return (
    <Sheet open={!!visit} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
        {visit && <TriageForm key={visit.id} visit={visit} onOpenChange={onOpenChange} onDone={onDone} />}
      </SheetContent>
    </Sheet>
  );
}

function TriageForm({ visit, onOpenChange, onDone }: { visit: Visit; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  const [f, setF] = useState<Form>(EMPTY);
  const [priority, setPriority] = useState<VisitPriority>(visit.priority);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"save" | "send" | null>(null);

  useEffect(() => {
    api<{ triage: Triage | null }>(`/api/visits/${visit.id}/triage`).then((r) => {
      if (r.ok && r.data.triage) {
        const t = r.data.triage;
        const next = { ...EMPTY, notes: t.notes ?? "" };
        for (const { key } of FIELDS) next[key] = t[key] == null ? "" : String(t[key]);
        setF(next);
      } else if (visit.status === "registered") {
        api(`/api/visits/${visit.id}`, { method: "PATCH", body: { action: "start_triage" } }).then(onDone);
      }
      setLoading(false);
    });
  }, []);

  const vitals = { bp_systolic: num(f.bp_systolic), bp_diastolic: num(f.bp_diastolic), temperature: num(f.temperature), pulse: num(f.pulse), resp_rate: num(f.resp_rate), spo2: num(f.spo2), pain_score: num(f.pain_score) };
  const flags = vitalFlags(vitals);
  const bmiVal = bmi(num(f.weight), num(f.height));

  async function save(send: boolean) {
    setBusy(send ? "send" : "save");
    const r = await api(`/api/visits/${visit.id}/triage`, { method: "PUT", body: { ...f, priority, send_to_doctor: send } });
    setBusy(null);
    if (!r.ok) return toast.error(r.error);
    toast.success(send ? "Sent to the doctor’s queue" : "Vitals saved");
    onDone();
    if (send) onOpenChange(false);
  }

  return (
    <>
      <SheetHeader className="border-b p-4">
        <SheetTitle>Triage · {visit.patient_name}</SheetTitle>
        <SheetDescription>
          Queue no. {visit.queue_no ?? "-"} · {visit.patient_no}{visit.date_of_birth ? ` · ${ageOf(visit.date_of_birth)}` : ""}{visit.sex ? ` · ${visit.sex}` : ""}
        </SheetDescription>
      </SheetHeader>
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {visit.complaint && <p className="rounded-lg bg-muted p-3 text-sm"><span className="font-semibold">Complaint:</span> {visit.complaint}</p>}
        {visit.allergies && (
          <p className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"><AlertTriangle className="h-4 w-4 shrink-0" /> Allergies: {visit.allergies}</p>
        )}
        {loading ? (
          <p className="py-8 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin text-primary" /></p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {FIELDS.map((x) => (
                <div key={x.key} className="space-y-1">
                  <Label htmlFor={`tv-${x.key}`} className="text-xs">{x.label} <span className="font-normal text-muted-foreground">({x.unit})</span></Label>
                  <Input id={`tv-${x.key}`} type="number" inputMode="decimal" step={x.step ?? "1"} value={f[x.key]} onChange={(e) => setF({ ...f, [x.key]: e.target.value })} className="h-10" />
                </div>
              ))}
              <div className="space-y-1">
                <Label className="text-xs">BMI <span className="font-normal text-muted-foreground">(auto)</span></Label>
                <div className="flex h-10 items-center rounded-md border bg-muted px-3 text-sm font-medium">
                  {bmiVal ?? "—"}{bmiVal ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">{bmiCategory(bmiVal)}</span> : null}
                </div>
              </div>
            </div>
            {flags.length > 0 && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-300">
                <p className="mb-1 flex items-center gap-1.5 font-semibold"><AlertTriangle className="h-4 w-4" /> Check these readings</p>
                <ul className="list-inside list-disc">{flags.map((x) => <li key={x}>{x}</li>)}</ul>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="tv-priority">Visit priority</Label>
              <select id="tv-priority" value={priority} onChange={(e) => setPriority(e.target.value as VisitPriority)} className="h-10 w-full rounded-md border bg-background px-3 text-sm">
                {(["routine", "urgent", "emergency"] as const).map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tv-notes">Nursing notes</Label>
              <Textarea id="tv-notes" rows={3} maxLength={1000} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
            </div>
          </>
        )}
      </div>
      <SheetFooter className="flex-row gap-2 border-t p-4">
        <Button variant="outline" className="flex-1" disabled={!!busy || loading} onClick={() => save(false)}>
          {busy === "save" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save
        </Button>
        <Button className="flex-1" disabled={!!busy || loading} onClick={() => save(true)}>
          {busy === "send" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Save &amp; send to doctor
        </Button>
      </SheetFooter>
    </>
  );
}
