"use client";

import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { CATEGORY_LABEL, ageOf, fullName, type Patient } from "@/lib/patients-types";
import { api, formatDatePlain } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BrandImage } from "@/components/site/brand-image";
import { CrestFallback } from "@/components/site/logo";
import { QrCode } from "./qr-code";

/** Credit-card style patient ID card (85.6 x 54 mm proportions). Prints on its own via the .rx-print-area rules. */
export function PatientCard({ p }: { p: Patient }) {
  return (
    <div className="rx-print-area mx-auto w-[360px] max-w-full overflow-hidden rounded-2xl bg-white text-slate-900 shadow-md ring-1 ring-slate-200" style={{ aspectRatio: "85.6 / 54" }}>
      <div className="flex items-center gap-2 bg-[#0E8FAE] px-3 py-2 text-white">
        <BrandImage sources={[BRAND.logoLocal, BRAND.logoRemote]} alt="" className="h-9 w-9 rounded-full bg-white object-contain p-0.5" fallback={<CrestFallback className="h-9 w-8" />} />
        <div className="leading-tight">
          <p className="text-[11px] font-extrabold uppercase tracking-wide">Bayero University, Kano</p>
          <p className="text-[10px] opacity-90">University Clinic · Patient Card</p>
        </div>
      </div>
      <div className="grid grid-cols-[1fr_auto] gap-x-3 px-3 pt-2">
        <div className="min-w-0">
          <p className="truncate text-[15px] font-extrabold leading-tight">{fullName(p).toUpperCase()}</p>
          <p className="mt-0.5 font-mono text-[13px] font-bold text-[#0A5C73]">{p.patient_no}</p>
          <dl className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10px]">
            <div><dt className="text-slate-500">Category</dt><dd className="font-semibold">{CATEGORY_LABEL[p.category]}</dd></div>
            <div><dt className="text-slate-500">ID no.</dt><dd className="truncate font-semibold">{p.id_no || "—"}</dd></div>
            <div><dt className="text-slate-500">Sex / Age</dt><dd className="font-semibold">{p.sex ? p.sex[0].toUpperCase() + p.sex.slice(1) : "—"}{p.date_of_birth ? ` · ${ageOf(p.date_of_birth)}` : ""}</dd></div>
            <div><dt className="text-slate-500">Blood group / Genotype</dt><dd className="font-semibold">{p.blood_group || "—"} / {p.genotype || "—"}</dd></div>
          </dl>
        </div>
        <div className="flex flex-col items-center gap-1">
          {p.photo_url ? (
            <img src={p.photo_url} alt={fullName(p)} className="h-[54px] w-[54px] rounded-md border border-slate-300 bg-slate-50 object-cover" />
          ) : (
            <div className="flex h-[54px] w-[54px] items-center justify-center rounded-md border-2 border-dashed border-slate-300 text-[9px] text-slate-400">Photo</div>
          )}
          <div className="text-slate-900" title={`Scan to look up ${p.patient_no}`}>
            <QrCode text={p.patient_no} className="h-[54px] w-[54px]" />
          </div>
        </div>
      </div>
      <p className="px-3 pt-1.5 text-[8.5px] leading-snug text-slate-500">
        Issued {formatDatePlain(p.created_at.slice(0, 10))}. Present this card at the clinic records desk. If found, return to BUK Clinic, Kano.
      </p>
    </div>
  );
}

/** Opens the patient card and refetches the patient first so the photo (single-read column) is fresh. */
export function PatientCardDialog({ patient, open, onOpenChange }: { patient: Patient | null; open: boolean; onOpenChange: (v: boolean) => void }) {
  const [fresh, setFresh] = useState<Patient | null>(null);
  useEffect(() => {
    if (!open || !patient) return;
    let live = true;
    api<{ patient: Patient }>(`/api/patients/${patient.id}`).then((r) => live && r.ok && setFresh(r.data.patient));
    return () => {
      live = false;
      setFresh(null);
    };
  }, [open, patient]);
  const d = fresh ?? patient;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rx-dialog max-w-md bg-slate-100 dark:bg-slate-900">
        <DialogHeader className="rx-hide-print">
          <DialogTitle>Patient card</DialogTitle>
          <DialogDescription>Print on card stock or save as PDF. The QR code opens the patient number for search.</DialogDescription>
        </DialogHeader>
        {d && <PatientCard p={d} />}
        <div className="rx-hide-print flex justify-end">
          <Button size="sm" onClick={() => window.print()}><Printer className="mr-1.5 h-4 w-4" /> Print card</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
