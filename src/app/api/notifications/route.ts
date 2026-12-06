import { query } from "@/lib/db";
import { requireRole, json } from "@/lib/auth";
import { cookies } from "next/headers";
import { nowLagos } from "@/lib/slots";
import type { Role } from "@/lib/roles";

export const dynamic = "force-dynamic";

type Item = { kind: string; title: string; detail: string | null; at: string | null };

const ts = (v: string | null) => {
  if (!v) return null;
  const iso = v.replace(" ", "T");
  return iso.endsWith("+00") ? iso + ":00" : iso;
};

/**
 * Notification feed since the user's PREVIOUS login (the login route stores it in the `notif_since` cookie;
 * falls back to the last 24 h). Doctor: resulted lab tests, waiting patients, today's booked appointments.
 * Patient: sent prescriptions, completed lab results. Lab: pending tests. Pharmacist: prescriptions to dispense.
 */
export async function GET() {
  const { user, error } = await requireRole("patient", "records", "nurse", "doctor", "lab", "pharmacist", "admin");
  if (error) return error;
  const store = await cookies();
  const sinceCookie = store.get("notif_since")?.value;
  const since = sinceCookie && !Number.isNaN(new Date(sinceCookie).getTime()) ? sinceCookie : new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const today = nowLagos().date;
  const items: Item[] = [];
  const role: Role = user!.role;

  if (role === "doctor") {
    const labs = await query<{ test_name: string; patient_name: string; resulted_at: string }>(
      `SELECT l.test_name, trim(p.first_name || ' ' || p.last_name) AS patient_name, l.resulted_at::text AS resulted_at
       FROM lab_requests l JOIN visits v ON v.id = l.visit_id JOIN patients p ON p.id = l.patient_id
       WHERE l.resulted_at >= $1 AND (v.doctor_id = $2 OR v.doctor_id IS NULL) ORDER BY l.resulted_at DESC LIMIT 15`,
      [since, user!.id]
    );
    for (const l of labs) items.push({ kind: "lab_result", title: `Lab result ready: ${l.test_name}`, detail: `${l.patient_name}`, at: ts(l.resulted_at) });
    const waiting = await query<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM visits WHERE visit_date = $1 AND status = 'waiting_doctor'`,
      [today]
    );
    if (waiting[0].n > 0) items.push({ kind: "queue", title: `${waiting[0].n} patient${waiting[0].n === 1 ? "" : "s"} waiting for a doctor`, detail: "Open the patient queue", at: null });
    const appts = await query<{ n: number }>("SELECT COUNT(*)::int AS n FROM appointments WHERE appt_date = $1 AND status = 'booked'", [today]);
    if (appts[0].n > 0) items.push({ kind: "appointments", title: `${appts[0].n} booked appointment${appts[0].n === 1 ? "" : "s"} today`, detail: "Check today's schedule", at: null });
  }

  if (role === "patient") {
    const [me] = await query<{ id: number }>("SELECT id FROM patients WHERE user_id = $1", [user!.id]);
    if (me) {
      const rx = await query<{ rx_no: string; sent_at: string }>(
        `SELECT rx_no, sent_at::text AS sent_at FROM prescriptions WHERE sent_at >= $1 AND visit_id IN (SELECT id FROM visits WHERE patient_id = $2) ORDER BY sent_at DESC LIMIT 10`,
        [since, me.id]
      );
      for (const r of rx) items.push({ kind: "prescription", title: `Prescription ${r.rx_no} ready at the pharmacy`, detail: null, at: ts(r.sent_at) });
      const labs = await query<{ test_name: string; resulted_at: string }>(
        `SELECT l.test_name, l.resulted_at::text AS resulted_at FROM lab_requests l JOIN visits v ON v.id = l.visit_id
         WHERE l.patient_id = $1 AND l.status = 'completed' AND l.resulted_at >= $2 ORDER BY l.resulted_at DESC LIMIT 10`,
        [me.id, since]
      );
      for (const l of labs) items.push({ kind: "lab_result", title: `Lab result ready: ${l.test_name}`, detail: "See My health record", at: ts(l.resulted_at) });
    }
  }

  if (role === "lab") {
    const pending = await query<{ n: number }>("SELECT COUNT(*)::int AS n FROM lab_requests WHERE status IN ('requested','collected')");
    if (pending[0].n > 0) items.push({ kind: "lab_pending", title: `${pending[0].n} test${pending[0].n === 1 ? "" : "s"} awaiting the laboratory`, detail: "Open the lab worklist", at: null });
  }

  if (role === "pharmacist") {
    const pending = await query<{ n: number }>("SELECT COUNT(*)::int AS n FROM prescriptions WHERE sent_at IS NOT NULL AND dispensed_at IS NULL");
    if (pending[0].n > 0) items.push({ kind: "rx_pending", title: `${pending[0].n} prescription${pending[0].n === 1 ? "" : "s"} to dispense`, detail: "Open dispensing", at: null });
  }

  if (role === "nurse" || role === "records" || role === "admin") {
    const waiting = await query<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM visits WHERE visit_date = $1 AND status IN ('registered','triage')`,
      [today]
    );
    if (waiting[0].n > 0) items.push({ kind: "queue", title: `${waiting[0].n} patient${waiting[0].n === 1 ? "" : "s"} checked in / in triage`, detail: role === "nurse" ? "Open queue & triage" : "Open check-in & queue", at: null });
  }

  return json({ since, count: items.length, items: items.slice(0, 20) });
}
