"use client";

import { Printer } from "lucide-react";
import { formatDatePlain, todayISO } from "@/lib/api";
import { ageOf, fullName } from "@/lib/patients-types";
import { bmi } from "@/lib/visits-types";
import type { PatientChartData } from "@/lib/chart-types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Letterhead } from "@/components/consultation/letterhead";

const SHEET = "rx-print-area relative mx-auto w-full max-w-[794px] overflow-hidden bg-white p-6 text-[13px] leading-relaxed text-slate-900 shadow-sm ring-1 ring-slate-200 sm:p-10";
const TYPE_LABEL: Record<string, string> = { walk_in: "Walk-in", appointment: "Appointment", follow_up: "Follow-up", emergency: "Emergency" };
const NOTE_LABEL: Record<string, string> = { observation: "Observation", procedure: "Procedure", medication_given: "Medication given", education: "Health education", other: "Note" };

function Field({ label, value }: { label: string; value: string }) {
  return (
    <p>
      <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</span>
      <span className="font-semibold">{value}</span>
    </p>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-5">
      <h3 className="border-b border-slate-300 pb-1 text-[11px] font-bold uppercase tracking-widest text-[#0A5C73]">{title}</h3>
      <div className="mt-2">{children}</div>
    </section>
  );
}

/** A4 medical-record summary generated from chart data (already privacy-filtered by loadChart for the patient audience). */
export function ChartSummarySheet({ data, printedBy }: { data: PatientChartData; printedBy?: string }) {
  const p = data.patient;
  const staff = data.audience === "staff";
  const withVitals = data.visits.filter((v) => v.vitals).slice(0, 5);
  const withNotes = data.visits.filter((v) => v.nursing_notes.length > 0);
  return (
    <article className={SHEET} aria-label="Medical record summary">
      <Letterhead title="Medical Record Summary" numberLabel="Patient No." number={p.patient_no} />

      <section className="mt-5 flex items-center gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
        {p.photo_url ? (
          <img src={p.photo_url} alt={fullName(p)} className="h-20 w-20 rounded-md border border-slate-300 object-cover" />
        ) : (
          <div className="flex h-20 w-20 items-center justify-center rounded-md border-2 border-dashed border-slate-300 text-[9px] text-slate-400">Photo</div>
        )}
        <div className="grid flex-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
          <Field label="Patient" value={fullName(p)} />
          <Field label="Age / Sex" value={`${p.date_of_birth ? ageOf(p.date_of_birth) : "—"}${p.sex ? ` · ${p.sex}` : ""}`} />
          <Field label="Blood group / Genotype" value={`${p.blood_group || "—"} / ${p.genotype || "—"}`} />
          <Field label="Phone" value={p.phone || "—"} />
        </div>
      </section>

      <div className="mt-3 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
        <p><span className="font-semibold">Known allergies: </span><span className={p.allergies ? "font-semibold text-red-700" : ""}>{p.allergies || "None reported"}</span></p>
        <p><span className="font-semibold">Chronic conditions: </span>{p.chronic_conditions || "None reported"}</p>
      </div>

      <Section title={`Visits (${data.visits.length})`}>
        {data.visits.length === 0 ? (
          <p className="text-slate-500">No visits on record.</p>
        ) : (
          <table className="w-full text-[12px]">
            <thead>
              <tr className="border-b border-slate-300 text-left text-[10px] uppercase tracking-wider text-slate-500">
                <th className="py-1.5">Date</th><th className="py-1.5">Type</th><th className="py-1.5">Diagnosis</th><th className="py-1.5">Treatment / advice</th>
              </tr>
            </thead>
            <tbody>
              {data.visits.slice(0, 12).map((v) => (
                <tr key={v.id} className="border-b border-slate-200 align-top">
                  <td className="py-1.5 whitespace-nowrap">{formatDatePlain(v.visit_date)}</td>
                  <td className="py-1.5">{TYPE_LABEL[v.type] ?? v.type}</td>
                  <td className="py-1.5">{v.diagnoses.map((d) => (d.icd10_code ? `${d.description} (${d.icd10_code})` : d.description)).join("; ") || v.complaint || "—"}</td>
                  <td className="py-1.5 max-w-[260px]">
                    {v.treatment_plan || v.advice || "—"}
                    {v.follow_up_date && <span className="block text-[11px] text-slate-500">Follow-up: {formatDatePlain(v.follow_up_date)}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      {withVitals.length > 0 && (
        <Section title="Recent vitals">
          <table className="w-full text-[12px]">
            <thead>
              <tr className="border-b border-slate-300 text-left text-[10px] uppercase tracking-wider text-slate-500">
                <th className="py-1.5">Date</th><th className="py-1.5">BP</th><th className="py-1.5">Temp</th><th className="py-1.5">Pulse</th><th className="py-1.5">SpO₂</th><th className="py-1.5">Weight</th><th className="py-1.5">BMI</th>
              </tr>
            </thead>
            <tbody>
              {withVitals.map((v) => {
                const t = v.vitals!;
                const b = bmi(t.weight, t.height);
                return (
                  <tr key={v.id} className="border-b border-slate-200">
                    <td className="py-1.5">{formatDatePlain(v.visit_date)}</td>
                    <td className="py-1.5">{t.bp_systolic != null ? `${t.bp_systolic}/${t.bp_diastolic}` : "—"}</td>
                    <td className="py-1.5">{t.temperature ?? "—"}</td>
                    <td className="py-1.5">{t.pulse ?? "—"}</td>
                    <td className="py-1.5">{t.spo2 != null ? `${t.spo2}%` : "—"}</td>
                    <td className="py-1.5">{t.weight ?? "—"}</td>
                    <td className="py-1.5">{b ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Section>
      )}

      {staff && withNotes.length > 0 && (
        <Section title="Nursing notes">
          <ul className="space-y-1 text-[12px]">
            {withNotes.flatMap((v) =>
              v.nursing_notes.map((n, i) => (
                <li key={`${v.id}-${i}`} className="border-b border-slate-100 py-1">
                  <span className="font-semibold">{formatDatePlain(v.visit_date)}</span> · {NOTE_LABEL[n.note_type] ?? n.note_type}: {n.note}
                  {n.created_by_name && <span className="text-slate-500"> ({n.created_by_name})</span>}
                </li>
              ))
            )}
          </ul>
        </Section>
      )}

      {data.immunizations.length > 0 && (
        <Section title="Immunisations">
          <ul className="space-y-0.5 text-[12px]">
            {data.immunizations.map((i) => (
              <li key={i.id}>{i.vaccine}{i.dose ? ` · ${i.dose}` : ""} — given {formatDatePlain(i.date_given)}{i.next_due ? ` · next due ${formatDatePlain(i.next_due)}` : ""}</li>
            ))}
          </ul>
        </Section>
      )}

      {data.documents.length > 0 && (
        <Section title="Documents issued">
          <ul className="space-y-0.5 text-[12px]">
            {data.documents.map((d) => (
              <li key={`${d.kind}-${d.id}`}>{d.title} — {d.no} · {formatDatePlain(d.issued_at.slice(0, 10))}</li>
            ))}
          </ul>
        </Section>
      )}

      <footer className="mt-8 border-t border-slate-300 pt-3 text-[10.5px] text-slate-500">
        Confidential medical record. Generated {formatDatePlain(todayISO())}{printedBy ? ` by ${printedBy}` : ""} from the BUK Clinic records system. Handle in line with patient-privacy policy.
      </footer>
    </article>
  );
}

export function ChartSummaryDialog({ data, open, onOpenChange, printedBy }: { data: PatientChartData | null; open: boolean; onOpenChange: (v: boolean) => void; printedBy?: string }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rx-dialog max-h-[92vh] w-[96vw] max-w-[860px] overflow-y-auto bg-slate-100 p-3 dark:bg-slate-900 sm:p-5">
        <DialogHeader className="rx-hide-print">
          <DialogTitle>Medical record summary</DialogTitle>
          <DialogDescription>Use Print, then choose “Save as PDF” as the destination to keep a copy.</DialogDescription>
        </DialogHeader>
        <div className="rx-hide-print flex justify-end">
          <Button size="sm" disabled={!data} onClick={() => window.print()}>
            <Printer className="mr-1.5 h-4 w-4" /> Print / Save as PDF
          </Button>
        </div>
        {data && <ChartSummarySheet data={data} printedBy={printedBy} />}
      </DialogContent>
    </Dialog>
  );
}
