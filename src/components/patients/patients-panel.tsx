"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CreditCard, Loader2, Pencil, Phone, Search, UserPlus, Users } from "lucide-react";
import { api, formatDatePlain } from "@/lib/api";
import type { Role } from "@/lib/roles";
import { CATEGORY_LABEL, ageOf, fullName, type Patient } from "@/lib/patients-types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/dashboard/stat-card";
import { PatientFormSheet } from "./patient-form";
import { PatientCardDialog } from "./patient-card";
import { PatientPhoto } from "./photo-upload";
import { PatientChart } from "@/components/chart/patient-chart";

function initialsOf(p: Patient) {
  return ((p.first_name[0] ?? "") + (p.last_name[0] ?? "")).toUpperCase();
}

/** Patient search + registration (records) and read/clinical-update (nurse, doctor). */
export function PatientsPanel({ role }: { role: Role }) {
  const canRegister = role === "records" || role === "admin";
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Patient[] | null>(null);
  const [selected, setSelected] = useState<Patient | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Patient | null>(null);
  const [cardOf, setCardOf] = useState<Patient | null>(null);
  const seq = useRef(0);

  const load = useCallback((term: string) => {
    const my = ++seq.current;
    api<{ patients: Patient[] }>(`/api/patients?q=${encodeURIComponent(term)}`).then((r) => {
      if (my === seq.current) setItems(r.ok ? r.data.patients : []);
    });
  }, []);

  // Debounced search
  useEffect(() => {
    const t = setTimeout(() => load(q), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [q, load]);

  function saved(p: Patient) {
    setSelected(p);
    load(q);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative max-w-md flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, patient no., matric / staff no., phone…" className="h-10 pl-9" aria-label="Search patients" />
        </div>
        {canRegister && (
          <Button className="ml-auto" onClick={() => { setEditing(null); setFormOpen(true); }}>
            <UserPlus className="mr-1.5 h-4 w-4" /> Register patient
          </Button>
        )}
      </div>

      {items === null ? (
        <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[72px] rounded-xl" />)}</div>
      ) : items.length === 0 ? (
        <EmptyState icon={Users} title={q ? "No patient found" : "No patients registered yet"} desc={q ? "Check the spelling, or try the patient number or phone." : canRegister ? "Use Register patient to add the first one." : "Registered patients will appear here."} />
      ) : (
        <div className="space-y-2">
          {items.map((p) => (
            <button key={p.id} type="button" onClick={() => setSelected(p)} className="flex w-full items-center gap-3 rounded-xl border bg-card p-3 text-left transition-all hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">{initialsOf(p)}</span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-2">
                  <span className="font-semibold">{fullName(p)}</span>
                  <Badge variant="secondary" className="rounded-full text-[10px]">{CATEGORY_LABEL[p.category]}</Badge>
                  {p.has_account && <Badge variant="secondary" className="rounded-full bg-primary/10 text-[10px] text-primary">Portal</Badge>}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  <span className="font-mono">{p.patient_no}</span>{p.id_no ? ` · ${p.id_no}` : ""}{p.sex ? ` · ${p.sex}` : ""}{p.date_of_birth ? ` · ${ageOf(p.date_of_birth)}` : ""}
                </span>
              </span>
              {p.phone && <span className="hidden items-center gap-1 text-xs text-muted-foreground sm:flex"><Phone className="h-3 w-3" />{p.phone}</span>}
            </button>
          ))}
        </div>
      )}

      <ProfileSheet
        patient={selected}
        role={role}
        onClose={() => setSelected(null)}
        onEdit={() => { setEditing(selected); setFormOpen(true); }}
        onCard={() => setCardOf(selected)}
      />
      <PatientFormSheet patient={editing} mode={canRegister ? "full" : "clinical"} open={formOpen} onOpenChange={setFormOpen} onSaved={saved} />
      <PatientCardDialog patient={cardOf} open={!!cardOf} onOpenChange={(v) => !v && setCardOf(null)} />
    </div>
  );
}

function Row({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="grid grid-cols-[130px_1fr] gap-2 border-b py-2 text-sm last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="whitespace-pre-wrap font-medium">{value || "—"}</dd>
    </div>
  );
}

function ProfileSheet({ patient, role, onClose, onEdit, onCard }: { patient: Patient | null; role: Role; onClose: () => void; onEdit: () => void; onCard: () => void }) {
  const p = patient;
  const [fresh, setFresh] = useState<Patient | null>(null);
  useEffect(() => {
    if (!p) return;
    let live = true;
    api<{ patient: Patient }>(`/api/patients/${p.id}`).then((r) => live && r.ok && setFresh(r.data.patient));
    return () => {
      live = false;
      setFresh(null);
    };
  }, [p]);
  const d = fresh ?? p;
  const canEdit = role === "records" || role === "admin" || role === "nurse" || role === "doctor";
  // Clinical history is for clinical staff only; the records desk sees demographics.
  const showChart = role === "doctor" || role === "nurse" || role === "admin";
  return (
    <Sheet open={!!p} onOpenChange={(v) => !v && onClose()}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-2xl">
        {d && (
          <>
            <SheetHeader className="border-b p-5">
              <div className="flex items-center gap-3">
                <PatientPhoto patient={d} canUpload={role === "records" || role === "admin"} onUpdated={setFresh} className="h-14 w-14" />
                <div className="min-w-0">
                  <SheetTitle className="truncate">{fullName(d)}</SheetTitle>
                  <SheetDescription>
                    <span className="font-mono">{d.patient_no}</span> · {CATEGORY_LABEL[d.category]}{d.sex ? ` · ${d.sex}` : ""}{d.date_of_birth ? ` · ${ageOf(d.date_of_birth)}` : ""}
                  </SheetDescription>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-2">
                {canEdit && <Button size="sm" onClick={onEdit}><Pencil className="mr-1.5 h-3.5 w-3.5" /> {role === "records" || role === "admin" ? "Edit" : "Update clinical info"}</Button>}
                <Button size="sm" variant="outline" onClick={onCard}><CreditCard className="mr-1.5 h-3.5 w-3.5" /> Patient card</Button>
              </div>
            </SheetHeader>
            <Tabs defaultValue="bio" className="flex min-h-0 flex-1 flex-col">
              <TabsList className={`mx-5 mt-4 grid ${showChart ? "grid-cols-4" : "grid-cols-3"}`}>
                <TabsTrigger value="bio">Biodata</TabsTrigger>
                <TabsTrigger value="clinical">Medical info</TabsTrigger>
                <TabsTrigger value="nok">Next of kin</TabsTrigger>
                {showChart && <TabsTrigger value="chart">Medical record</TabsTrigger>}
              </TabsList>
              <div className="scroll-slim min-h-0 flex-1 overflow-y-auto px-5 pb-6">
                <TabsContent value="bio">
                  <dl>
                    <Row label="Date of birth" value={d.date_of_birth ? formatDatePlain(d.date_of_birth) : null} />
                    <Row label="Marital status" value={d.marital_status} />
                    <Row label="State of origin" value={d.state_of_origin} />
                    <Row label="Nationality" value={d.nationality} />
                    <Row label="Occupation" value={d.occupation} />
                    <Row label="Phone" value={d.phone} />
                    <Row label="Email" value={d.email} />
                    <Row label="Address" value={d.address} />
                    <Row label="ID / matric no." value={d.id_no} />
                    <Row label="Faculty" value={d.faculty} />
                    <Row label="Department" value={d.department} />
                    <Row label="Level" value={d.level} />
                    <Row label="Registered" value={formatDatePlain(d.created_at.slice(0, 10))} />
                    <Row label="Portal login" value={d.has_account ? "Yes" : "No"} />
                  </dl>
                </TabsContent>
                <TabsContent value="clinical">
                  <dl>
                    <Row label="Blood group" value={d.blood_group} />
                    <Row label="Genotype" value={d.genotype} />
                    <Row label="Known allergies" value={d.allergies || "None reported"} />
                    <Row label="Chronic conditions" value={d.chronic_conditions || "None reported"} />
                  </dl>
                </TabsContent>
                {showChart && <TabsContent value="chart" className="pt-2"><PatientChart mode="staff" patientId={d.id} /></TabsContent>}
                <TabsContent value="nok">
                  <dl>
                    <Row label="Name" value={d.nok_name} />
                    <Row label="Relationship" value={d.nok_relationship} />
                    <Row label="Phone" value={d.nok_phone} />
                    <Row label="Address" value={d.nok_address} />
                  </dl>
                </TabsContent>
              </div>
            </Tabs>
          </>
        )}
        {p && !d && <div className="flex flex-1 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>}
      </SheetContent>
    </Sheet>
  );
}
