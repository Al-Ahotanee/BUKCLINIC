import { query } from "@/lib/db";
import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { INVOICE_SELECT } from "@/lib/billing";
import type { InvoiceSummary } from "@/lib/billing-types";

export const dynamic = "force-dynamic";

// Patient portal: my bills (read-only). Void invoices are hidden; waived ones show with their label.
export async function GET() {
  const { user, error } = await requireRole("patient");
  if (error) return error;
  const rows = await query<InvoiceSummary>(
    `${INVOICE_SELECT} WHERE p.user_id = $1 AND i.status <> 'void' ORDER BY i.created_at DESC, i.id DESC LIMIT 100`,
    [user!.id]
  );
  if (!rows.length) {
    const [me] = await query<{ id: number }>("SELECT id FROM patients WHERE user_id = $1", [user!.id]);
    if (!me) return fail("No patient record found for this account", 404);
  }
  await audit(user!, "view", "invoices", undefined, "own invoices");
  return json({ invoices: rows });
}
