import { query } from "./db";
import { isValidDate, nowLagos } from "./slots";
import {
  BLOOD_GROUPS, CLINICAL_FIELDS, DEMOGRAPHIC_FIELDS, GENOTYPES,
  type Patient, type PatientCategory,
} from "./patients-types";

export const PATIENT_COLUMNS = `p.id, p.patient_no, p.user_id, (p.user_id IS NOT NULL) AS has_account, p.category, p.first_name, p.last_name, p.other_names,
  p.sex, to_char(p.date_of_birth,'YYYY-MM-DD') AS date_of_birth, p.marital_status, p.phone, p.email, p.address, p.state_of_origin,
  p.nationality, p.occupation, p.id_no, p.faculty, p.department, p.level, p.blood_group, p.genotype, p.allergies,
  p.chronic_conditions, p.nok_name, p.nok_relationship, p.nok_phone, p.nok_address, p.active, p.created_at::text AS created_at`;

/** Single-patient reads include the photo; list/search reads do not (the data URL can be large). */
export const PATIENT_COLUMNS_WITH_PHOTO = `${PATIENT_COLUMNS}, p.photo_url`;

export async function getPatient(id: number): Promise<Patient | undefined> {
  const rows = await query<Patient>(`SELECT ${PATIENT_COLUMNS_WITH_PHOTO} FROM patients p WHERE p.id = $1`, [id]);
  return rows[0];
}

const MAX: Record<string, number> = {
  first_name: 80, last_name: 80, other_names: 80, marital_status: 20, phone: 30, email: 120, address: 300, state_of_origin: 40,
  nationality: 60, occupation: 80, id_no: 40, faculty: 100, department: 100, level: 20, allergies: 1000, chronic_conditions: 1000,
  nok_name: 120, nok_relationship: 40, nok_phone: 30, nok_address: 300, blood_group: 4, genotype: 3,
};

export type Clean = Record<string, string | null>;

/** Validates and trims the fields present in `b`. Only keys in `allowed` are considered.
 * `requireSex` enforces sex at registration (UAT finding F-03 — sex drives reference ranges and dosing). */
export function cleanPatientInput(b: Record<string, unknown>, allowed: readonly string[], requireNames: boolean, requireSex = false): { data: Clean; error?: string } {
  const data: Clean = {};
  for (const k of allowed) {
    if (!(k in b)) continue;
    const raw = b[k];
    const v = typeof raw === "string" ? raw.trim() : raw == null ? "" : String(raw).trim();
    data[k] = v === "" ? null : v.slice(0, MAX[k] ?? 200);
  }
  if (requireNames || "first_name" in data) if (!data.first_name) return { data, error: "Enter the patient's first name" };
  if (requireNames || "last_name" in data) if (!data.last_name) return { data, error: "Enter the patient's last name" };
  if (requireSex && !data.sex) return { data, error: "Choose the patient's sex" };
  if (data.category && !["student", "staff", "dependant", "other"].includes(data.category)) return { data, error: "Choose a valid patient category" };
  if (data.sex && !["male", "female"].includes(data.sex)) return { data, error: "Choose male or female" };
  if (data.date_of_birth) {
    if (!isValidDate(data.date_of_birth)) return { data, error: "Enter a valid date of birth" };
    if (data.date_of_birth > nowLagos().date) return { data, error: "Date of birth cannot be in the future" };
  }
  if (data.email && !/^\S+@\S+\.\S+$/.test(data.email)) return { data, error: "Enter a valid email address" };
  if (data.phone && !/^[+\d][\d\s-]{6,}$/.test(data.phone)) return { data, error: "Enter a valid phone number" };
  if (data.nok_phone && !/^[+\d][\d\s-]{6,}$/.test(data.nok_phone)) return { data, error: "Enter a valid next-of-kin phone number" };
  if (data.blood_group && !(BLOOD_GROUPS as readonly string[]).includes(data.blood_group)) return { data, error: "Choose a valid blood group" };
  if (data.genotype && !(GENOTYPES as readonly string[]).includes(data.genotype)) return { data, error: "Choose a valid genotype" };
  return { data };
}

export const ALL_FIELDS: readonly string[] = [...DEMOGRAPHIC_FIELDS, ...CLINICAL_FIELDS];
export const CLINICAL_ONLY: readonly string[] = CLINICAL_FIELDS;
export type { PatientCategory };
