"use client";

import { useCallback, useEffect, useState } from "react";
import { FileBadge2, Loader2, Printer, Send } from "lucide-react";
import { toast } from "sonner";
import { api, formatDatePlain, todayISO } from "@/lib/api";
import { ageOf } from "@/lib/patients-types";
import {
  CERT_LABEL, REFERRAL_DEPARTMENTS, URGENCY_LABEL,
  type CertificateDoc, type CertType, type ReferralDoc, type Urgency, type VisitDocSummary,
} from "@/lib/documents-types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Letterhead, SignatureBlock } from "./letterhead";

function issued(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "long", year: "numeric" }).format(d);
}

const pronoun = (sex: "male" | "female" | null) => (sex === "male" ? "He" : sex === "female" ? "She" : "The patient");

function PatientBox({ doc }: { doc: { patient_name: string; patient_no: string; id_no: string | null; sex: "male" | "female" | null; date_of_birth: string | null } }) {
  return (
    <section className="mt-5 grid gap-x-8 gap-y-2 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
      <Field label="Patient" value={doc.patient_name} />
      <Field label="Patient No." value={doc.patient_no} />
      <Field label="Matric / Staff ID" value={doc.id_no || "—"} />
      <Field label="Age / Sex" value={`${doc.date_of_birth ? ageOf(doc.date_of_birth) : "—"}${doc.sex ? ` · ${doc.sex}` : ""}`} />
    </section>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <p>
      <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</span>
      <span className="font-semibold">{value}</span>
    </p>
  );
}

const SHEET = "rx-print-area relative mx-auto w-full max-w-[794px] overflow-hidden bg-white p-6 text-[13px] leading-relaxed text-slate-900 shadow-sm ring-1 ring-slate-200 sm:p-10";

/** Medical certificate (sick leave, fitness, rest). */
export function CertificateSheet({ doc }: { doc: CertificateDoc }) {
  const who = doc.patient_name;
  const seen = doc.visit_date ? formatDatePlain(doc.visit_date) : issued(doc.issued_at);
  return (
    <article className={SHEET} aria-label={`Certificate ${doc.cert_no}`}>
      <Letterhead title="Medical Certificate" numberLabel="Certificate No." number={doc.cert_no} />
      <PatientBox doc={doc} />
      <h3 className="mt-6 text-center text-base font-extrabold uppercase tracking-widest text-[#0A5C73]">{CERT_LABEL[doc.cert_type]}</h3>

      <div className="mt-4 space-y-3 text-[13.5px] leading-7">
        <p>
          This is to certify that <strong>{who}</strong> ({doc.patient_no}) was seen and examined at the Bayero University Clinic on <strong>{seen}</strong>
          {doc.diagnosis_summary && doc.cert_type !== "fitness" ? <> and was found to be suffering from <strong>{doc.diagnosis_summary}</strong></> : null}.
        </p>
        {doc.cert_type === "sick_leave" && doc.days && doc.from_date && doc.to_date && (
          <p>
            {pronoun(doc.sex)} is therefore advised to be on <strong>sick leave for {doc.days} day{doc.days === 1 ? "" : "s"}</strong>, from{" "}
            <strong>{formatDatePlain(doc.from_date)}</strong> to <strong>{formatDatePlain(doc.to_date)}</strong> (inclusive), and is expected to resume normal activities after this period unless otherwise advised.
          </p>
        )}
        {doc.cert_type === "rest" && doc.days && doc.from_date && doc.to_date && (
          <p>
            {pronoun(doc.sex)} is advised to rest and be <strong>excused from lectures, practicals and strenuous duties for {doc.days} day{doc.days === 1 ? "" : "s"}</strong>, from{" "}
            <strong>{formatDatePlain(doc.from_date)}</strong> to <strong>{formatDatePlain(doc.to_date)}</strong>.
          </p>
        )}
        {doc.cert_type === "fitness" && (
          <p>
            On clinical examination, {pronoun(doc.sex)} was found to be <strong>medically fit</strong> for normal academic, work and physical activities on the date of examination.
          </p>
        )}
        {doc.remarks && (
          <p>
            <span className="font-semibold">Remarks: </span>
            <span className="whitespace-pre-wrap">{doc.remarks}</span>
          </p>
        )}
        <p className="text-[12px] text-slate-600">Date issued: {issued(doc.issued_at)}</p>
      </div>

      <SignatureBlock
        name={doc.doctor_name}
        specialization={doc.specialization}
        note="This certificate is issued on clinical findings at the time of examination. It is valid only with the doctor's name and the clinic certificate number above."
      />
    </article>
  );
}

/** Referral letter to another hospital / department. */
export function ReferralSheet({ doc }: { doc: ReferralDoc }) {
  return (
    <article className={SHEET} aria-label={`Referral ${doc.ref_no}`}>
      <Letterhead title="Referral Letter" numberLabel="Referral No." number={doc.ref_no} />
      <section className="mt-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">To</p>
          <p className="text-base font-bold">{doc.referred_to}</p>
          {doc.department && <p className="text-sm text-slate-600">Department: {doc.department}</p>}
        </div>
        <div className="text-right">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Date</p>
          <p className="font-semibold">{issued(doc.issued_at)}</p>
          {doc.urgency !== "routine" && (
            <p className={`mt-1 inline-block rounded px-2 py-0.5 text-xs font-bold uppercase ${doc.urgency === "emergency" ? "bg-red-600 text-white" : "bg-amber-500 text-white"}`}>
              {URGENCY_LABEL[doc.urgency]}
            </p>
          )}
        </div>
      </section>

      <PatientBox doc={doc} />

      <div className="mt-5 space-y-4">
        <p>Dear Colleague,</p>
        <p>
          Kindly see and manage <strong>{doc.patient_name}</strong>, who was seen at the Bayero University Clinic{doc.visit_date ? <> on {formatDatePlain(doc.visit_date)}</> : null}.
        </p>
        <div>
          <h3 className="text-[11px] font-bold uppercase tracking-widest text-[#0A5C73]">Reason for referral</h3>
          <p className="mt-1 whitespace-pre-wrap font-medium">{doc.reason}</p>
        </div>
        {doc.clinical_summary && (
          <div>
            <h3 className="text-[11px] font-bold uppercase tracking-widest text-[#0A5C73]">Clinical summary</h3>
            <p className="mt-1 whitespace-pre-wrap">{doc.clinical_summary}</p>
          </div>
        )}
        <div>
          <h3 className="text-[11px] font-bold uppercase tracking-widest text-[#0A5C73]">Known allergies</h3>
          <p className="mt-1">{doc.allergies || "None reported"}</p>
        </div>
        <p>Thank you for your assistance.</p>
      </div>

      <SignatureBlock
        name={doc.doctor_name}
        specialization={doc.specialization}
        note="Please send feedback or discharge summary to the Bayero University Clinic. This letter is confidential medical information."
      />
    </article>
  );
}

/** Loads a saved certificate or referral and shows it with Print / Save as PDF. */
export function DocumentDialog({ target, onOpenChange }: { target: { kind: "certificate" | "referral"; id: number } | null; onOpenChange: (v: boolean) => void }) {
  const [state, setState] = useState<{ key: string; doc?: CertificateDoc | ReferralDoc; error?: string }>({ key: "" });
  const key = target ? `${target.kind}-${target.id}` : "";

  useEffect(() => {
    if (!target) return;
    let live = true;
    api<{ document: CertificateDoc | ReferralDoc }>(`/api/documents/${target.kind}/${target.id}`).then((r) => {
      if (live) setState(r.ok ? { key, doc: r.data.document } : { key, error: r.error });
    });
    return () => {
      live = false;
    };
  }, [target, key]);

  const doc = state.key === key ? state.doc : undefined;
  const error = state.key === key ? state.error : undefined;
  return (
    <Dialog open={!!target} onOpenChange={onOpenChange}>
      <DialogContent className="rx-dialog max-h-[92vh] w-[96vw] max-w-[860px] overflow-y-auto bg-slate-100 p-3 dark:bg-slate-900 sm:p-5">
        <DialogHeader className="rx-hide-print">
          <DialogTitle>{target?.kind === "referral" ? "Referral letter" : "Medical certificate"}</DialogTitle>
          <DialogDescription>Use Print, then choose “Save as PDF” as the destination to keep a copy.</DialogDescription>
        </DialogHeader>
        <div className="rx-hide-print flex justify-end">
          <Button size="sm" disabled={!doc} onClick={() => window.print()}>
            <Printer className="mr-1.5 h-4 w-4" /> Print / Save as PDF
          </Button>
        </div>
        {doc ? (
          target?.kind === "referral" ? <ReferralSheet doc={doc as ReferralDoc} /> : <CertificateSheet doc={doc as CertificateDoc} />
        ) : error ? (
          <p className="py-10 text-center text-sm text-destructive">{error}</p>
        ) : (
          <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** "Documents" tab inside the doctor's consultation: issue certificates / referrals and reopen them. */
export function DocumentsTab({ visitId }: { visitId: number }) {
  const [docs, setDocs] = useState<VisitDocSummary[] | null>(null);
  const [open, setOpen] = useState<{ kind: "certificate" | "referral"; id: number } | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ documents: VisitDocSummary[] }>(`/api/consultation/${visitId}/documents`);
    if (r.ok) setDocs(r.data.documents);
  }, [visitId]);
  useEffect(() => {
    let live = true;
    api<{ documents: VisitDocSummary[] }>(`/api/consultation/${visitId}/documents`).then((r) => {
      if (live && r.ok) setDocs(r.data.documents);
    });
    return () => {
      live = false;
    };
  }, [visitId]);

  async function created(kind: "certificate" | "referral", id: number) {
    await load();
    setOpen({ kind, id });
  }

  return (
    <div className="space-y-4">
      {docs && docs.length > 0 && (
        <ul className="space-y-2">
          {docs.map((d) => (
            <li key={`${d.kind}-${d.id}`} className="flex items-center gap-3 rounded-lg border p-3 text-sm">
              <FileBadge2 className="h-4 w-4 shrink-0 text-primary" />
              <span className="min-w-0 flex-1">
                <span className="font-medium">{d.title}</span>
                <span className="block text-xs text-muted-foreground">{d.no} · {issued(d.issued_at)}</span>
              </span>
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen({ kind: d.kind, id: d.id })}>
                <Printer className="mr-1.5 h-3.5 w-3.5" /> View / print
              </Button>
            </li>
          ))}
        </ul>
      )}
      <CertificateForm visitId={visitId} onCreated={(id) => created("certificate", id)} />
      <ReferralForm visitId={visitId} onCreated={(id) => created("referral", id)} />
      <DocumentDialog target={open} onOpenChange={(v) => !v && setOpen(null)} />
    </div>
  );
}

function CertificateForm({ visitId, onCreated }: { visitId: number; onCreated: (id: number) => void }) {
  const [type, setType] = useState<CertType>("sick_leave");
  const [from, setFrom] = useState(todayISO());
  const [days, setDays] = useState("3");
  const [summary, setSummary] = useState("");
  const [remarks, setRemarks] = useState("");
  const [busy, setBusy] = useState(false);

  async function issue() {
    setBusy(true);
    const r = await api<{ id: number; no: string }>(`/api/consultation/${visitId}/documents`, {
      method: "POST",
      body: { kind: "certificate", cert_type: type, from_date: from, days, diagnosis_summary: summary, remarks },
    });
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    toast.success(`Certificate ${r.data.no} issued`);
    setRemarks("");
    onCreated(r.data.id);
  }

  return (
    <div className="space-y-3 rounded-xl border p-4">
      <p className="text-sm font-semibold">Issue a medical certificate</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="cert-type">Type</Label>
          <Select value={type} onValueChange={(v) => setType(v as CertType)}>
            <SelectTrigger id="cert-type"><SelectValue /></SelectTrigger>
            <SelectContent>
              {(Object.keys(CERT_LABEL) as CertType[]).map((k) => <SelectItem key={k} value={k}>{CERT_LABEL[k]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {type !== "fitness" && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="cert-from">Starting</Label>
              <Input id="cert-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cert-days">Number of days</Label>
              <Input id="cert-days" type="number" min={1} max={90} value={days} onChange={(e) => setDays(e.target.value)} />
            </div>
          </>
        )}
      </div>
      {type !== "fitness" && (
        <div className="space-y-1.5">
          <Label htmlFor="cert-dx">Diagnosis on the certificate <span className="font-normal text-muted-foreground">(blank = use this visit&apos;s diagnoses)</span></Label>
          <Input id="cert-dx" value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="e.g. Acute malaria" />
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="cert-remarks">Remarks (optional)</Label>
        <Textarea id="cert-remarks" rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
      </div>
      <Button type="button" onClick={issue} disabled={busy}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileBadge2 className="mr-2 h-4 w-4" />}Issue certificate</Button>
    </div>
  );
}

function ReferralForm({ visitId, onCreated }: { visitId: number; onCreated: (id: number) => void }) {
  const [to, setTo] = useState("");
  const [dept, setDept] = useState<string>("");
  const [urgency, setUrgency] = useState<Urgency>("routine");
  const [reason, setReason] = useState("");
  const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);

  async function issue() {
    setBusy(true);
    const r = await api<{ id: number; no: string }>(`/api/consultation/${visitId}/documents`, {
      method: "POST",
      body: { kind: "referral", referred_to: to, department: dept, urgency, reason, clinical_summary: summary },
    });
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    toast.success(`Referral ${r.data.no} issued`);
    setReason(""); setSummary("");
    onCreated(r.data.id);
  }

  return (
    <div className="space-y-3 rounded-xl border p-4">
      <p className="text-sm font-semibold">Write a referral letter</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="ref-to">Refer to (hospital / clinic)</Label>
          <Input id="ref-to" value={to} onChange={(e) => setTo(e.target.value)} placeholder="e.g. Aminu Kano Teaching Hospital" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ref-urgency">Urgency</Label>
          <Select value={urgency} onValueChange={(v) => setUrgency(v as Urgency)}>
            <SelectTrigger id="ref-urgency"><SelectValue /></SelectTrigger>
            <SelectContent>
              {(Object.keys(URGENCY_LABEL) as Urgency[]).map((k) => <SelectItem key={k} value={k}>{URGENCY_LABEL[k]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ref-dept">Department</Label>
        <Select value={dept} onValueChange={setDept}>
          <SelectTrigger id="ref-dept"><SelectValue placeholder="Choose department (optional)" /></SelectTrigger>
          <SelectContent>{REFERRAL_DEPARTMENTS.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ref-reason">Reason for referral</Label>
        <Textarea id="ref-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ref-summary">Clinical summary <span className="font-normal text-muted-foreground">(blank = use this visit&apos;s saved notes)</span></Label>
        <Textarea id="ref-summary" rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} />
      </div>
      <Button type="button" onClick={issue} disabled={busy}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Issue referral</Button>
    </div>
  );
}
