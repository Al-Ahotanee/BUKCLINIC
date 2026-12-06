"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import {
  BLOOD_GROUPS, CATEGORY_LABEL, FACULTIES, GENOTYPES, MARITAL, NIGERIAN_STATES, NK_RELATIONSHIPS,
  type Patient, type PatientCategory,
} from "@/lib/patients-types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";

type Form = Record<string, string>;
const BLANK: Form = {
  category: "student", first_name: "", last_name: "", other_names: "", sex: "", date_of_birth: "", marital_status: "", phone: "", email: "",
  address: "", state_of_origin: "", nationality: "Nigerian", occupation: "", id_no: "", faculty: "", department: "", level: "",
  blood_group: "", genotype: "", allergies: "", chronic_conditions: "",
  nok_name: "", nok_relationship: "", nok_phone: "", nok_address: "", portal_email: "", portal_password: "",
};
const NONE = "__none";

function toForm(p: Patient | null): Form {
  if (!p) return { ...BLANK };
  const f: Form = { ...BLANK };
  for (const k of Object.keys(BLANK)) {
    const v = (p as unknown as Record<string, unknown>)[k];
    if (typeof v === "string") f[k] = v;
  }
  return f;
}

/**
 * Registration / edit form. `mode` decides which fields are editable:
 * - "full": records officer and admin (everything)
 * - "clinical": nurse and doctor (blood group, genotype, allergies, chronic conditions only)
 */
export function PatientFormSheet({
  patient, mode, open, onOpenChange, onSaved,
}: {
  patient: Patient | null;
  mode: "full" | "clinical";
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSaved: (p: Patient) => void;
}) {
  const [f, setF] = useState<Form>(BLANK);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      setF(toForm(patient));
      setError("");
    }, 0);
    return () => clearTimeout(t);
  }, [open, patient]);

  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }));
  const full = mode === "full";
  const editing = !!patient;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (full && !editing && !f.sex) {
      setError("Choose the patient's sex");
      toast.error("Choose the patient's sex");
      return;
    }
    setBusy(true);
    setError("");
    const body: Form = { ...f };
    if (!full) for (const k of Object.keys(body)) if (!["blood_group", "genotype", "allergies", "chronic_conditions"].includes(k)) delete body[k];
    if (editing) {
      delete body.portal_email;
      delete body.portal_password;
    }
    const r = editing
      ? await api<{ patient: Patient }>(`/api/patients/${patient!.id}`, { method: "PATCH", body })
      : await api<{ patient: Patient }>("/api/patients", { method: "POST", body });
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      toast.error(r.error);
      return;
    }
    toast.success(editing ? "Patient record updated" : `Patient registered: ${r.data.patient.patient_no}`);
    onSaved(r.data.patient);
    onOpenChange(false);
  }

  const T = (k: string, label: string, opts: { type?: string; required?: boolean; placeholder?: string; list?: string } = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={`pf-${k}`}>{label}{opts.required && <span className="text-destructive"> *</span>}</Label>
      <Input id={`pf-${k}`} type={opts.type ?? "text"} value={f[k]} onChange={(e) => set(k, e.target.value)} required={opts.required} placeholder={opts.placeholder} list={opts.list} disabled={!full && !["blood_group", "genotype"].includes(k)} />
    </div>
  );
  const S = (k: string, label: string, options: readonly string[], disabled = false, required = false) => (
    <div className="space-y-1.5">
      <Label htmlFor={`pf-${k}`}>{label}{required && <span className="text-destructive"> *</span>}</Label>
      <Select value={f[k] || (required ? "" : NONE)} onValueChange={(v) => set(k, v === NONE ? "" : v)} disabled={disabled} required={required}>
        <SelectTrigger id={`pf-${k}`}><SelectValue placeholder="Select" /></SelectTrigger>
        <SelectContent>
          {!required && <SelectItem value={NONE}>Not stated</SelectItem>}
          {options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-2xl">
        <SheetHeader className="border-b p-5">
          <SheetTitle>{editing ? (full ? "Edit patient" : "Update clinical information") : "Register a new patient"}</SheetTitle>
          <SheetDescription>{editing ? `${patient!.first_name} ${patient!.last_name} · ${patient!.patient_no}` : "A patient number is issued automatically when you save."}</SheetDescription>
        </SheetHeader>
        <datalist id="pf-faculties">{FACULTIES.map((x) => <option key={x} value={x} />)}</datalist>
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="scroll-slim min-h-0 flex-1 space-y-6 overflow-y-auto p-5">
            {full && (
              <>
                <section className="space-y-3">
                  <h3 className="text-sm font-semibold text-primary">Personal details</h3>
                  <div className="space-y-1.5">
                    <Label htmlFor="pf-category">Patient category</Label>
                    <Select value={f.category} onValueChange={(v) => set("category", v)}>
                      <SelectTrigger id="pf-category"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {(Object.keys(CATEGORY_LABEL) as PatientCategory[]).map((c) => <SelectItem key={c} value={c}>{CATEGORY_LABEL[c]}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {T("last_name", "Surname", { required: true })}
                    {T("first_name", "First name", { required: true })}
                    {T("other_names", "Other names")}
                    {S("sex", "Sex", ["male", "female"], false, true)}
                    {T("date_of_birth", "Date of birth", { type: "date" })}
                    {S("marital_status", "Marital status", MARITAL)}
                    {S("state_of_origin", "State of origin", NIGERIAN_STATES)}
                    {T("nationality", "Nationality")}
                    {T("occupation", "Occupation")}
                  </div>
                </section>
                <section className="space-y-3">
                  <h3 className="text-sm font-semibold text-primary">Contact and institution</h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {T("phone", "Phone number", { placeholder: "0803 000 0000" })}
                    {T("email", "Email", { type: "email" })}
                    {T("id_no", f.category === "student" ? "Matric / registration number" : "Staff / ID number")}
                    {T("level", "Level (students)", { placeholder: "e.g. 300" })}
                    {T("faculty", "Faculty", { list: "pf-faculties" })}
                    {T("department", "Department")}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pf-address">Home address</Label>
                    <Textarea id="pf-address" rows={2} value={f.address} onChange={(e) => set("address", e.target.value)} />
                  </div>
                </section>
              </>
            )}

            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-primary">Medical information</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {S("blood_group", "Blood group", BLOOD_GROUPS)}
                {S("genotype", "Genotype", GENOTYPES)}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pf-allergies">Known allergies</Label>
                <Textarea id="pf-allergies" rows={2} value={f.allergies} onChange={(e) => set("allergies", e.target.value)} placeholder="Drug, food or other allergies. Leave blank if none." />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pf-chronic">Chronic conditions</Label>
                <Textarea id="pf-chronic" rows={2} value={f.chronic_conditions} onChange={(e) => set("chronic_conditions", e.target.value)} placeholder="e.g. Asthma, hypertension, sickle cell disease" />
              </div>
            </section>

            {full && (
              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-primary">Next of kin</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  {T("nok_name", "Full name")}
                  {S("nok_relationship", "Relationship", NK_RELATIONSHIPS)}
                  {T("nok_phone", "Phone number")}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pf-nokaddr">Address</Label>
                  <Textarea id="pf-nokaddr" rows={2} value={f.nok_address} onChange={(e) => set("nok_address", e.target.value)} />
                </div>
              </section>
            )}

            {full && !editing && (
              <section className="space-y-3 rounded-xl border border-dashed p-4">
                <h3 className="text-sm font-semibold text-primary">Patient portal login (optional)</h3>
                <p className="text-xs text-muted-foreground">Lets the patient book appointments, chat with doctors and see their prescriptions. Share the password privately.</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {T("portal_email", "Login email", { type: "email" })}
                  {T("portal_password", "Temporary password (min 8)")}
                </div>
              </section>
            )}
            {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          </div>
          <SheetFooter className="border-t p-4">
            <div className="flex w-full justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button type="submit" disabled={busy}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{editing ? "Save changes" : "Register patient"}</Button>
            </div>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
