// Shared (client + server safe) patient types and option lists.
export type PatientCategory = "student" | "staff" | "dependant" | "other";

export type Patient = {
  id: number;
  patient_no: string;
  user_id: number | null;
  has_account?: boolean;
  category: PatientCategory;
  first_name: string;
  last_name: string;
  other_names: string | null;
  sex: "male" | "female" | null;
  date_of_birth: string | null;
  marital_status: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  state_of_origin: string | null;
  nationality: string | null;
  occupation: string | null;
  id_no: string | null;
  faculty: string | null;
  department: string | null;
  level: string | null;
  blood_group: string | null;
  genotype: string | null;
  allergies: string | null;
  chronic_conditions: string | null;
  nok_name: string | null;
  nok_relationship: string | null;
  nok_phone: string | null;
  nok_address: string | null;
  /** Passport photo as a small data URL (only present on single-patient reads, never in search lists). */
  photo_url: string | null;
  active: boolean;
  created_at: string;
};

/** Fields editable on the registration form (everything the records officer enters). */
export const DEMOGRAPHIC_FIELDS = [
  "category", "first_name", "last_name", "other_names", "sex", "date_of_birth", "marital_status", "phone", "email",
  "address", "state_of_origin", "nationality", "occupation", "id_no", "faculty", "department", "level",
  "nok_name", "nok_relationship", "nok_phone", "nok_address",
] as const;
/** Clinical fields that nurses and doctors may also update. */
export const CLINICAL_FIELDS = ["blood_group", "genotype", "allergies", "chronic_conditions"] as const;

export const CATEGORY_LABEL: Record<PatientCategory, string> = { student: "Student", staff: "Staff", dependant: "Staff dependant", other: "Other" };
export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
export const GENOTYPES = ["AA", "AS", "SS", "AC", "SC"] as const;
export const MARITAL = ["Single", "Married", "Divorced", "Widowed"] as const;
export const NK_RELATIONSHIPS = ["Father", "Mother", "Spouse", "Brother", "Sister", "Guardian", "Friend", "Other"] as const;
export const NIGERIAN_STATES = [
  "Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue", "Borno", "Cross River", "Delta", "Ebonyi", "Edo", "Ekiti",
  "Enugu", "FCT Abuja", "Gombe", "Imo", "Jigawa", "Kaduna", "Kano", "Katsina", "Kebbi", "Kogi", "Kwara", "Lagos", "Nasarawa", "Niger",
  "Ogun", "Ondo", "Osun", "Oyo", "Plateau", "Rivers", "Sokoto", "Taraba", "Yobe", "Zamfara",
] as const;
export const FACULTIES = [
  "Agriculture", "Allied Health Sciences", "Arts and Islamic Studies", "Clinical Sciences", "Communication", "Computer Science and Information Technology",
  "Dentistry", "Earth and Environmental Sciences", "Education", "Engineering", "Law", "Life Sciences", "Medicine", "Pharmaceutical Sciences",
  "Physical Sciences", "Social and Management Sciences", "Veterinary Medicine",
] as const;

export function fullName(p: Pick<Patient, "first_name" | "last_name" | "other_names">): string {
  return [p.first_name, p.other_names, p.last_name].filter(Boolean).join(" ");
}

export function ageOf(dob: string | null): string {
  if (!dob) return "";
  const b = new Date(dob + "T00:00:00Z");
  if (Number.isNaN(b.getTime())) return "";
  const now = new Date();
  let years = now.getUTCFullYear() - b.getUTCFullYear();
  const m = now.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < b.getUTCDate())) years--;
  if (years < 1) {
    const months = Math.max(0, years * 12 + 12 + m - (now.getUTCDate() < b.getUTCDate() ? 1 : 0));
    return `${months} mo`;
  }
  return `${years} yrs`;
}
