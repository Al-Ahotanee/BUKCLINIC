import { query } from "@/lib/db";
import { requireRole, json } from "@/lib/auth";
import type { Icd10 } from "@/lib/consultation-types";

export const dynamic = "force-dynamic";

// Search the ICD-10 shortlist by code or words: ?q=malaria
export async function GET(req: Request) {
  const { error } = await requireRole("doctor", "nurse", "admin");
  if (error) return error;
  const q = (new URL(req.url).searchParams.get("q") || "").trim().toLowerCase().slice(0, 60);
  const rows = await query<Icd10>(
    `SELECT code, description, category FROM icd10_codes
     WHERE $1 = '' OR lower(code) LIKE $2 OR lower(description) LIKE $3 OR lower(coalesce(category,'')) LIKE $3
     ORDER BY CASE WHEN lower(code) LIKE $2 THEN 0 ELSE 1 END, code LIMIT 15`,
    [q, `${q}%`, `%${q}%`]
  );
  return json({ codes: rows });
}
