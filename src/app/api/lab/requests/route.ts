import { query } from "@/lib/db";
import { requireRole, json } from "@/lib/auth";
import { nowLagos } from "@/lib/slots";
import { LAB_SELECT } from "@/lib/lab-select";
import type { LabWorkItem } from "@/lib/ancillary-types";

export const dynamic = "force-dynamic";

// Laboratory worklist: ?view=pending (default) | done (completed today)
export async function GET(req: Request) {
  const { error } = await requireRole("lab", "admin", "doctor");
  if (error) return error;
  const view = new URL(req.url).searchParams.get("view") === "done" ? "done" : "pending";
  const rows =
    view === "pending"
      ? await query<LabWorkItem>(`${LAB_SELECT} WHERE l.status IN ('requested','collected') ORDER BY (l.priority = 'urgent') DESC, l.id`)
      : await query<LabWorkItem>(`${LAB_SELECT} WHERE l.status = 'completed' AND (l.resulted_at AT TIME ZONE 'Africa/Lagos')::date = $1 ORDER BY l.resulted_at DESC`, [nowLagos().date]);
  return json({ view, requests: rows });
}
