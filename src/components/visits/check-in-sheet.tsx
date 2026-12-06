"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { api, formatTime, todayISO } from "@/lib/api";
import { ageOf, fullName, type Patient } from "@/lib/patients-types";
import { PRIORITY_LABEL, TYPE_LABEL, type VisitPriority, type VisitType } from "@/lib/visits-types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { TicketVisit } from "./queue-ticket";

const SELECT_CLS = "h-10 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Check a patient in: search the register, choose visit type / priority / doctor, issue a queue number. */
export function CheckInSheet({ open, onOpenChange, onDone, onTicket }: { open: boolean; onOpenChange: (o: boolean) => void; onDone: (queueNo: number) => void; onTicket: (t: TicketVisit) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-lg">
        {open && <CheckInForm onOpenChange={onOpenChange} onDone={onDone} onTicket={onTicket} />}
      </SheetContent>
    </Sheet>
  );
}

function CheckInForm({ onOpenChange, onDone, onTicket }: { onOpenChange: (o: boolean) => void; onDone: (queueNo: number) => void; onTicket: (t: TicketVisit) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Patient[] | null>(null);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [type, setType] = useState("walk_in");
  const [priority, setPriority] = useState<VisitPriority>("routine");
  const [doctorId, setDoctorId] = useState("");
  const [complaint, setComplaint] = useState("");
  const [doctors, setDoctors] = useState<Array<{ id: number; name: string }>>([]);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    api<{ doctors: Array<{ id: number; name: string }> }>("/api/doctors").then((r) => r.ok && setDoctors(r.data.doctors));
  }, []);

  useEffect(() => {
    if (patient) return;
    const my = ++seq.current;
    const t = setTimeout(() => {
      api<{ patients: Patient[] }>(`/api/patients?q=${encodeURIComponent(q)}`).then((r) => my === seq.current && setResults(r.ok ? r.data.patients.slice(0, 8) : []));
    }, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [q, patient]);

  async function submit() {
    if (!patient) return toast.error("Choose a patient first");
    setBusy(true);
    const r = await api<{ queue_no: number; id: number }>("/api/visits", {
      method: "POST",
      body: { patient_id: patient.id, type, priority: type === "emergency" ? "emergency" : priority, doctor_id: doctorId ? Number(doctorId) : null, complaint },
    });
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    toast.success(`Checked in — queue number ${r.data.queue_no}`);
    onDone(r.data.queue_no);
    // Hand the fresh ticket to the parent so it can be printed from a proper dialog.
    onTicket({
      patient_name: fullName(patient),
      patient_no: patient.patient_no,
      visit_date: todayISO(),
      arrived: formatTime(new Date().toISOString()),
      queue_no: r.data.queue_no,
      priority: (type === "emergency" ? "emergency" : priority) as VisitPriority,
      type: type as VisitType,
    });
    onOpenChange(false);
  }

  return (
    <>
        <SheetHeader className="border-b p-4">
          <SheetTitle>Check in patient</SheetTitle>
          <SheetDescription>Opens today’s visit and gives the patient a queue number.</SheetDescription>
        </SheetHeader>
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {!patient ? (
            <div className="space-y-2">
              <Label htmlFor="ci-search">Find patient</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input id="ci-search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, patient no., matric / staff no., phone" className="h-10 pl-9" />
              </div>
              {results === null ? (
                <p className="py-4 text-center text-sm text-muted-foreground"><Loader2 className="mx-auto h-4 w-4 animate-spin" /></p>
              ) : results.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">No matching patient. Register the patient first in the Patients section.</p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {results.map((p) => (
                    <li key={p.id}>
                      <button type="button" onClick={() => setPatient(p)} className="flex w-full items-center justify-between gap-3 p-3 text-left hover:bg-accent">
                        <span>
                          <span className="block text-sm font-semibold">{fullName(p)}</span>
                          <span className="block text-xs text-muted-foreground">{p.patient_no}{p.id_no ? ` · ${p.id_no}` : ""}{p.date_of_birth ? ` · ${ageOf(p.date_of_birth)}` : ""}</span>
                        </span>
                        <span className="text-xs font-medium text-primary">Select</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <div className="flex items-start justify-between gap-3 rounded-lg border bg-primary/5 p-3">
              <div>
                <p className="text-sm font-semibold">{fullName(patient)}</p>
                <p className="text-xs text-muted-foreground">{patient.patient_no}{patient.sex ? ` · ${patient.sex}` : ""}{patient.date_of_birth ? ` · ${ageOf(patient.date_of_birth)}` : ""}</p>
                {patient.allergies && <p className="mt-1 text-xs font-medium text-destructive">Allergies: {patient.allergies}</p>}
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={() => setPatient(null)}>Change</Button>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ci-type">Visit type</Label>
              <select id="ci-type" className={SELECT_CLS} value={type} onChange={(e) => setType(e.target.value)}>
                {(["walk_in", "follow_up", "emergency"] as const).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ci-priority">Priority</Label>
              <select id="ci-priority" className={SELECT_CLS} value={type === "emergency" ? "emergency" : priority} disabled={type === "emergency"} onChange={(e) => setPriority(e.target.value as VisitPriority)}>
                {(["routine", "urgent", "emergency"] as const).map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ci-doctor">Doctor <span className="font-normal text-muted-foreground">(optional)</span></Label>
            <select id="ci-doctor" className={SELECT_CLS} value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
              <option value="">Next available doctor</option>
              {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ci-complaint">Presenting complaint</Label>
            <Textarea id="ci-complaint" rows={3} maxLength={500} value={complaint} onChange={(e) => setComplaint(e.target.value)} placeholder="e.g. Headache and fever for 2 days" />
          </div>
        </div>
        <SheetFooter className="border-t p-4">
          <Button onClick={submit} disabled={busy || !patient} className="w-full">
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Check in
          </Button>
        </SheetFooter>
    </>
  );
}
