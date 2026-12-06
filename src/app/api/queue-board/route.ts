import { query } from "@/lib/db";
import { json } from "@/lib/auth";
import { nowLagos } from "@/lib/slots";

export const dynamic = "force-dynamic";

type BoardVisit = { queue_no: number | null; status: string; priority: string; arrived: string };

// PUBLIC waiting-room display board (no login): queue numbers and statuses only, never patient names.
// GET /api/queue-board
export async function GET() {
  const today = nowLagos().date;
  const visits = await query<BoardVisit>(
    `SELECT v.queue_no, v.status, v.priority, to_char(v.created_at AT TIME ZONE 'Africa/Lagos','HH24:MI') AS arrived
     FROM visits v WHERE v.visit_date = $1 AND v.status <> 'cancelled' ORDER BY v.queue_no NULLS LAST`,
    [today]
  );
  const open = visits.filter((v) => v.status !== "completed");
  return json({
    date: today,
    updated: nowLagos().time,
    serving: open.filter((v) => v.status === "in_consultation").map((v) => v.queue_no ?? 0),
    at_lab: open.filter((v) => v.status === "awaiting_lab").length,
    at_pharmacy: open.filter((v) => v.status === "awaiting_pharmacy").length,
    waiting: open
      .filter((v) => ["registered", "triage", "waiting_doctor"].includes(v.status))
      .map((v) => ({ queue_no: v.queue_no, priority: v.priority, arrived: v.arrived })),
    completed: visits.length - open.length,
  });
}
