import { query } from "./db";

/** Best-effort audit trail. Never throws: a logging failure must not break a clinical action. */
export async function audit(
  user: { id: number; name: string; role: string },
  action: string,
  entity: string,
  entityId?: string | number | null,
  detail?: string
) {
  try {
    await query("INSERT INTO audit_log (user_id, user_name, role, action, entity, entity_id, detail) VALUES ($1,$2,$3,$4,$5,$6,$7)", [
      user.id,
      user.name,
      user.role,
      action,
      entity,
      entityId == null ? null : String(entityId),
      detail ? detail.slice(0, 500) : null,
    ]);
  } catch {
    /* ignore */
  }
}
