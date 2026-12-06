"use client";

import { Printer } from "lucide-react";
import { formatDatePlain } from "@/lib/api";
import { PRIORITY_LABEL, TYPE_LABEL, type Visit } from "@/lib/visits-types";
import { BRAND } from "@/lib/brand";
import { useClinicSettings } from "@/lib/clinic-settings-client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BrandImage } from "@/components/site/brand-image";
import { CrestFallback } from "@/components/site/logo";
import { QrCode } from "@/components/patients/qr-code";

const PRIORITY_CLS: Record<string, string> = { routine: "bg-slate-800 text-white", urgent: "bg-amber-500 text-white", emergency: "bg-red-600 text-white" };

/** Just the fields a ticket needs — enough for a full Visit or a freshly built one at check-in. */
export type TicketVisit = Pick<Visit, "patient_name" | "patient_no" | "visit_date" | "arrived" | "queue_no" | "priority" | "type">;

/** Small thermal/queue ticket: prints on its own via the .rx-print-area rules. */
export function QueueTicketSheet({ v }: { v: TicketVisit }) {
  const clinic = useClinicSettings();
  return (
    <div className="rx-print-area mx-auto w-[300px] max-w-full bg-white p-5 text-center text-slate-900 shadow-md ring-1 ring-slate-200">
      <div className="flex items-center justify-center gap-2 text-left">
        <BrandImage sources={[BRAND.logoLocal, BRAND.logoRemote]} alt="" className="h-8 w-8 object-contain" fallback={<CrestFallback className="h-8 w-7" />} />
        <div className="leading-tight">
          <p className="text-[11px] font-extrabold uppercase tracking-wide">{clinic.name}</p>
          <p className="text-[10px] text-slate-500">{clinic.clinic_name} · queue ticket</p>
        </div>
      </div>
      <div className="mt-4 border-y-2 border-dashed border-slate-300 py-3">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">Queue number</p>
        <p className="text-6xl font-extrabold leading-none text-[#0A5C73]">{v.queue_no ?? "–"}</p>
      </div>
      <div className="mt-3 space-y-1 text-[12px]">
        <p className="font-bold">{v.patient_name}</p>
        <p className="font-mono text-[11px] text-slate-600">{v.patient_no}</p>
        <p className="text-slate-600">{formatDatePlain(v.visit_date)} · arrived {v.arrived}</p>
      </div>
      <div className="mt-3 flex items-center justify-center gap-2">
        <span className={`rounded px-2.5 py-1 text-[11px] font-bold uppercase ${PRIORITY_CLS[v.priority] ?? PRIORITY_CLS.routine}`}>{PRIORITY_LABEL[v.priority]}</span>
        <span className="rounded bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">{TYPE_LABEL[v.type] ?? v.type}</span>
      </div>
      <div className="mt-4 flex items-center justify-center gap-3">
        <div className="text-slate-900"><QrCode text={v.patient_no} className="h-14 w-14" /></div>
        <p className="max-w-[140px] text-left text-[9.5px] leading-snug text-slate-500">
          Please keep this ticket and wait for your number to be called. Present it at the nursing station.
        </p>
      </div>
      <p className="mt-3 text-[9px] text-slate-400">Ticket reprinted from the BUK Clinic records system.</p>
    </div>
  );
}

export function QueueTicketDialog({ visit, open, onOpenChange }: { visit: TicketVisit | null; open: boolean; onOpenChange: (v: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rx-dialog max-w-sm bg-slate-100 dark:bg-slate-900">
        <DialogHeader className="rx-hide-print">
          <DialogTitle>Queue ticket</DialogTitle>
          <DialogDescription>Hand to the patient or print for the waiting desk.</DialogDescription>
        </DialogHeader>
        {visit && <QueueTicketSheet v={visit} />}
        <div className="rx-hide-print flex justify-end">
          <Button size="sm" onClick={() => window.print()}><Printer className="mr-1.5 h-4 w-4" /> Print ticket</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
