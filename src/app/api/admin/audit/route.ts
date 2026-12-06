import { query } from "@/lib/db";
import { requireRole, json } from "@/lib/auth";
import { isoTs } from "@/lib/prescriptions";
import type { AuditRow } from "@/lib/reports-types";

export const dynamic = "force-dynamic";
const PAGE = 50;

// Admin: the audit trail, newest first. ?q=<text in name/action/entity/detail>&action=<exact action>&before=<id> for the next page.
export async function GET(req: Request) {
  const { error } = await requireRole("admin");
  if (error) return error;
  const sp = new URL(req.url).searchParams;
  const q = (sp.get("q") || "").trim().slice(0, 80);
  const action = (sp.get("action") || "").trim().slice(0, 60);
  const before = Number(sp.get("before"));

  const where: string[] = [];
  const args: unknown[] = [];
  if (q) {
    args.push(`%${q.replace(/[%_\\]/g, (c) => "\\" + c)}%`);
    const i = args.length;
    where.push(`(user_name ILIKE $${i} OR action ILIKE $${i} OR entity ILIKE $${i} OR entity_id ILIKE $${i} OR detail ILIKE $${i})`);
  }
  if (action) {
    args.push(action);
    where.push(`action = $${args.length}`);
  }
  if (Number.isInteger(before) && before > 0) {
    args.push(before);
    where.push(`id < $${args.length}`);
  }
  args.push(PAGE + 1);
  const rows = await query<AuditRow>(
    `SELECT id::int AS id, user_name, role, action, entity, entity_id, detail, created_at::text AS created_at
     FROM audit_log ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY id DESC LIMIT $${args.length}`,
    args
  );
  const more = rows.length > PAGE;
  const page = rows.slice(0, PAGE).map((r) => ({ ...r, created_at: isoTs(r.created_at) }));
  const actions = (await query<{ action: string }>("SELECT DISTINCT action FROM audit_log ORDER BY action")).map((a) => a.action);
  return json({ rows: page, next_before: more ? page[page.length - 1].id : null, actions });
}
