// Roles shared by client and server. Database CHECK constraint lives in src/lib/migrations.mjs (002_roles).
export const ROLES = ["patient", "doctor", "nurse", "records", "lab", "pharmacist", "admin"] as const;
export type Role = (typeof ROLES)[number];

/** Roles an administrator can create accounts for (patients register themselves or are registered by records staff). */
export const STAFF_ROLES = ["doctor", "nurse", "records", "lab", "pharmacist"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  patient: "Patient",
  doctor: "Doctor",
  nurse: "Nurse",
  records: "Records officer",
  lab: "Laboratory",
  pharmacist: "Pharmacist",
  admin: "Administrator",
};

export const PORTAL_LABEL: Record<Role, string> = {
  patient: "Patient portal",
  doctor: "Doctor portal",
  nurse: "Nursing station",
  records: "Records desk",
  lab: "Laboratory",
  pharmacist: "Pharmacy",
  admin: "Admin console",
};
