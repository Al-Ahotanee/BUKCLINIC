"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { faUserPlus } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { api, formatDatePlain } from "@/lib/api";
import type { Role } from "@/lib/roles";
import { CATEGORY_LABEL, ageOf, fullName, type Patient } from "@/lib/patients-types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Loader2, Pencil, CreditCard } from "lucide-react";
import { PatientFormSheet } from "./patient-form";
import { PatientCardDialog } from "./patient-card";
import { PatientPhoto } from "./photo-upload";
import { PatientChart } from "@/components/chart/patient-chart";

const PAGE_SIZE = 10;

function initialsOf(p: Patient) {
  return ((p.first_name[0] ?? "") + (p.last_name[0] ?? "")).toUpperCase();
}

/** Patient search + registration (records) and read/clinical-update (nurse, doctor).
 *  Formal, paginated table — built for registries that grow into the thousands. */
export function PatientsPanel({ role }: { role: Role }) {
  const canRegister = role === "records" || role === "admin";
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Patient[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Patient | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Patient | null>(null);
  const [cardOf, setCardOf] = useState<Patient | null>(null);
  const seq = useRef(0);

  const load = useCallback((term: string, pageNum: number) => {
    const my = ++seq.current;
    setBusy(true);
    api<{ patients: Patient[]; total: number }>(`/api/patients?q=${encodeURIComponent(term)}&limit=${PAGE_SIZE}&offset=${pageNum * PAGE_SIZE}`).then((r) => {
      if (my !== seq.current) return;
      if (r.ok) { setRows(r.data.patients); setTotal(r.data.total); }
      else { setRows([]); setTotal(0); }
      setBusy(false);
    });
  }, []);

  // Debounced server-side search; page resets with the query.
  useEffect(() => {
    const t = setTimeout(() => load(q, page), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [q, page, load]);

  function saved(p: Patient) {
    setSelected(p);
    load(q, page);
  }

  const columns: Column<Patient>[] = [
    {
      key: "name",
      header: "Patient",
      width: "26%",
      sortValue: (p) => fullName(p).toLowerCase(),
      render: (p) => (
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">{initialsOf(p)}</span>
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-x-2">
              <span className="truncate font-semibold">{fullName(p)}</span>
              {p.has_account && <Badge variant="secondary" className="rounded-full bg-primary/10 text-[10px] text-primary">Portal</Badge>}
            </span>
            <span className="block truncate text-xs text-muted-foreground">{p.id_no || "—"}</span>
          </span>
        </div>
      ),
    },
    { key: "patient_no", header: "Patient no.", nowrap: true, render: (p) => <span className="font-mono text-xs">{p.patient_no}</span> },
    { key: "category", header: "Category", render: (p) => <Badge variant="outline" className="capitalize">{CATEGORY_LABEL[p.category]}</Badge> },
    { key: "sex", header: "Sex", align: "center", render: (p) => <span className="capitalize">{p.sex || "—"}</span> },
    { key: "age", header: "Age", align: "right", sortValue: (p) => (p.date_of_birth ? new Date(p.date_of_birth).getTime() : null), render: (p) => (p.date_of_birth ? ageOf(p.date_of_birth) : "—") },
    { key: "phone", header: "Phone", render: (p) => <span className="tabular-nums">{p.phone || "—"}</span> },
    { key: "created_at", header: "Registered", align: "right", sortValue: (p) => p.created_at, render: (p) => <span className="text-muted-foreground">{formatDatePlain(p.created_at.slice(0, 10))}</span> },
  ];

  return (
    <div className="space-y-4">
      <DataTable<Patient>
        label="Patient registry"
        columns={columns}
        rows={rows}
        getRowKey={(p) => p.id}
        loading={rows === null}
        minWidth="860px"
        emptyTitle={q ? "No patient found" : "No patients registered yet"}
        emptyDesc={q ? "Check the spelling, or try the patient number or phone." : canRegister ? "Use Register patient to add the first one." : "Registered patients will appear here."}
        emptyAction={
          canRegister ? (
            <Button onClick={() => { setEditing(null); setFormOpen(true); }}>
              <FontAwesomeIcon icon={faUserPlus} className="mr-1.5 h-3.5 w-3.5" /> Register patient
            </Button>
          ) : undefined
        }
        search={{ value: q, onChange: (v) => { setQ(v); setPage(0); }, placeholder: "Search name, patient no., matric / staff no., phone…", label: "Search patients" }}
        server={{ page, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)), total, onPageChange: setPage }}
        onRowClick={(p) => setSelected(p)}
        toolbar={
          canRegister && total > 0 ? (
            <Button className="ml-auto" onClick={() => { setEditing(null); setFormOpen(true); }}>
              <FontAwesomeIcon icon={faUserPlus} className="mr-1.5 h-3.5 w-3.5" /> Register patient
            </Button>
          ) : undefined
        }
      />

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
