"use client";

import { useEffect, useState } from "react";
import { Loader2, Printer } from "lucide-react";
import { api, formatDatePlain } from "@/lib/api";
import { ageOf } from "@/lib/patients-types";
import type { LabWorkItem } from "@/lib/ancillary-types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Letterhead, SignatureBlock } from "@/components/consultation/letterhead";

const SHEET = "rx-print-area relative mx-auto w-full max-w-[794px] overflow-hidden bg-white p-6 text-[13px] leading-relaxed text-slate-900 shadow-sm ring-1 ring-slate-200 sm:p-10";
const FLAG_CLS: Record<string, string> = { normal: "text-emerald-700", high: "text-amber-700 font-semibold", low: "text-amber-700 font-semibold", critical: "text-red-700 font-bold" };

type LabReport = {
  visit: { id: number; visit_date: string; queue_no: number | null; type: string; doctor_name: string | null };
  tests: Array<LabWorkItem & { resulted_by_name: string | null }>;
};

function Field({ label, value }: { label: string; value: string }) {
  return (
    <p>
      <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</span>
      <span className="font-semibold">{value}</span>
    </p>
  );
}

/** A4 laboratory report for one clinic visit. */
export function LabReportSheet({ report }: { report: LabReport }) {
  const t = report.tests[0];
  const completed = report.tests.filter((x) => x.status === "completed");
  const anyPending = report.tests.some((x) => x.status !== "completed");
  return (
    <article className={SHEET} aria-label="Laboratory report">
      <Letterhead title="Laboratory Report" numberLabel="Visit" number={`#${report.visit.id} · ${formatDatePlain(report.visit.visit_date)}`} />
      <section className="mt-5 grid gap-x-8 gap-y-2 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
        {t && <Field label="Patient" value={t.patient_name} />}
        {t && <Field label="Patient No." value={t.patient_no} />}
        {t && <Field label="Age / Sex" value={`${t.date_of_birth ? ageOf(t.date_of_birth) : "—"}${t.sex ? ` · ${t.sex}` : ""}`} />}
        <Field label="Requesting clinician" value={report.visit.doctor_name || t?.requested_by_name || "—"} />
      </section>

      <table className="mt-5 w-full text-[13px]">
        <thead>
          <tr className="border-b-2 border-slate-300 text-left text-[10px] uppercase tracking-wider text-slate-500">
            <th className="py-2">Investigation</th>
            <th className="py-2">Result</th>
            <th className="py-2">Reference</th>
            <th className="py-2">Remark</th>
          </tr>
        </thead>
        <tbody>
          {report.tests.map((l) => (
            <tr key={l.id} className="border-b border-slate-200 align-top">
              <td className="py-2 font-medium">{l.test_name}</td>
              <td className="py-2">
                {l.status === "completed" ? (
                  <span className={l.flag ? FLAG_CLS[l.flag] ?? "" : ""}>
                    {l.result_value || "—"}{l.unit ? ` ${l.unit}` : ""}{l.flag && l.flag !== "normal" ? ` (${l.flag})` : ""}
                  </span>
                ) : (
                  <span className="italic text-slate-500">{l.status === "collected" ? "sample collected, awaiting result" : "requested"}</span>
                )}
              </td>
              <td className="py-2 text-slate-600">{l.reference_range || "—"}</td>
              <td className="py-2 max-w-[220px] whitespace-pre-wrap text-[12px] text-slate-600">{l.result_text || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {anyPending && (
        <p className="mt-3 rounded-md bg-amber-50 p-2 text-[12px] text-amber-800">
          Some tests on this request are not yet resulted — this is an interim report.
        </p>
      )}
      <p className="mt-3 text-[12px] text-slate-600">
        {completed.length} of {report.tests.length} test(s) resulted.
        {t?.resulted_by_name ? ` Resulted by ${t.resulted_by_name}.` : ""}
      </p>

      <SignatureBlock
        name={t?.resulted_by_name || "Laboratory scientist"}
        specialization={null}
        note="Laboratory results should be interpreted together with the clinical picture. This report is confidential medical information."
      />
    </article>
  );
}

/** Loads and prints one visit's lab report. */
export function LabReportDialog({ visitId, onOpenChange }: { visitId: number | null; onOpenChange: (v: boolean) => void }) {
  const [state, setState] = useState<{ key: number; report?: LabReport; error?: string } | null>(null);

  useEffect(() => {
    if (visitId == null) return;
    let live = true;
    api<LabReport>(`/api/lab/report?visit_id=${visitId}`).then((r) => {
      if (live) setState(r.ok ? { key: visitId, report: r.data } : { key: visitId, error: r.error });
    });
    return () => {
      live = false;
    };
  }, [visitId]);

  const report = state?.key === visitId ? state?.report : undefined;
  const error = state?.key === visitId ? state?.error : undefined;

  return (
    <Dialog open={visitId != null} onOpenChange={onOpenChange}>
      <DialogContent className="rx-dialog max-h-[92vh] w-[96vw] max-w-[860px] overflow-y-auto bg-slate-100 p-3 dark:bg-slate-900 sm:p-5">
        <DialogHeader className="rx-hide-print">
          <DialogTitle>Laboratory report</DialogTitle>
          <DialogDescription>Use Print, then choose “Save as PDF” as the destination to keep a copy.</DialogDescription>
        </DialogHeader>
        <div className="rx-hide-print flex justify-end">
          <Button size="sm" disabled={!report} onClick={() => window.print()}>
            <Printer className="mr-1.5 h-4 w-4" /> Print / Save as PDF
          </Button>
        </div>
        {report ? (
          <LabReportSheet report={report} />
        ) : error ? (
          <p className="py-10 text-center text-sm text-destructive">{error}</p>
        ) : (
          <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
        )}
      </DialogContent>
    </Dialog>
  );
}
