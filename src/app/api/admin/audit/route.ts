import { query } from "@/lib/db";
import { requireRole, json } from "@/lib/auth";
import { isoTs } from "@/lib/prescriptions";
import { toCsv } from "@/lib/reports";
import type { AuditRow } from "@/lib/reports-types";

export const dynamic = "force-dynamic";
const PAGE = 50;

// Admin: the audit trail, newest first. ?q=<text in name/action/entity/detail>&action=<exact action>
// Paginated for huge logs: ?limit=<1..200> (default 50) &offset= (returns { rows, total, actions }).
export async function GET(req: Request) {
  const { error } = await requireRole("admin");
  if (error) return error;
  const sp = new URL(req.url).searchParams;
  const q = (sp.get("q") || "").trim().slice(0, 80);
  const action = (sp.get("action") || "").trim().slice(0, 60);
  const before = Number(sp.get("before"));
  const limit = Math.min(Math.max(Number(sp.get("limit")) || PAGE, 1), 200);
  const offset = Math.max(Number(sp.get("offset")) || 0, 0);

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
  const whereSql = where.length ? "WHERE " + where.join(" AND ") : "";
  if (sp.get("format") === "csv") {
    const all = await query<AuditRow>(
      `SELECT id::int AS id, user_name, role, action, entity, entity_id, detail, created_at::text AS created_at
       FROM audit_log ${whereSql} ORDER BY id DESC LIMIT 5000`,
      args
    );
    const csv = toCsv(["id", "time", "user", "role", "action", "entity", "entity_id", "detail"], all.map((r) => [r.id, isoTs(r.created_at), r.user_name, r.role, r.action, r.entity, r.entity_id, r.detail]));
    return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="audit-log.csv"' } });
  }
  const [{ count }] = await query<{ count: number }>(
    `SELECT count(*)::int AS count FROM audit_log ${whereSql}`,
    args
  );
  const rows = await query<AuditRow>(
    `SELECT id::int AS id, user_name, role, action, entity, entity_id, detail, created_at::text AS created_at
     FROM audit_log ${whereSql} ORDER BY id DESC LIMIT $${args.length + 1} OFFSET $${args.length + 2}`,
    [...args, limit, offset]
  );
  const actions = (await query<{ action: string }>("SELECT DISTINCT action FROM audit_log ORDER BY action")).map((a) => a.action);
  return json({ rows: rows.map((r) => ({ ...r, created_at: isoTs(r.created_at) })), total: count, actions });
}
