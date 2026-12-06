import { query } from "@/lib/db";
import { requireRole, json } from "@/lib/auth";
import { nowLagos } from "@/lib/slots";
import { parseItems } from "@/lib/prescriptions";
import type { PharmacyItem } from "@/lib/ancillary-types";

export const dynamic = "force-dynamic";

const SELECT = `
  SELECT rx.id, rx.visit_id, rx.rx_no, rx.items, rx.instructions,
         to_char(rx.sent_at AT TIME ZONE 'Africa/Lagos','HH24:MI') AS sent_time, rx.dispensed_at::text AS dispensed_at, rx.dispense_note,
         p.patient_no, trim(p.first_name || ' ' || p.last_name) AS patient_name, p.allergies,
         d.name AS doctor_name, v.queue_no, c.diagnosis
  FROM prescriptions rx
  JOIN visits v ON v.id = rx.visit_id
  JOIN patients p ON p.id = v.patient_id
  LEFT JOIN consultation_records c ON c.visit_id = v.id
  LEFT JOIN users d ON d.id = COALESCE(v.doctor_id, c.doctor_id)`;

// Dispensing queue (clinic visits): ?view=pending (default) | done (dispensed today). Online-consultation prescriptions are collected by patients as printed forms.
export async function GET(req: Request) {
  const { error } = await requireRole("pharmacist", "admin");
  if (error) return error;
  const done = new URL(req.url).searchParams.get("view") === "done";
  const rows = done
    ? await query<PharmacyItem & { items: unknown }>(`${SELECT} WHERE rx.sent_at IS NOT NULL AND (rx.dispensed_at AT TIME ZONE 'Africa/Lagos')::date = $1 ORDER BY rx.dispensed_at DESC`, [nowLagos().date])
    : await query<PharmacyItem & { items: unknown }>(`${SELECT} WHERE rx.sent_at IS NOT NULL AND rx.dispensed_at IS NULL ORDER BY rx.sent_at`);
  return json({ view: done ? "done" : "pending", prescriptions: rows.map((r) => ({ ...r, items: parseItems(r.items) })) });
}
