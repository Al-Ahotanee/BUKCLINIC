/** Clinic identity shown on letterheads / printables. The administrator edits it (Settings); the defaults are placeholders. */
export type ClinicSettings = {
  name: string;
  clinic_name: string;
  address: string;
  phone: string;
  email: string;
  working_hours: string;
};

export const DEFAULT_CLINIC_SETTINGS: ClinicSettings = {
  name: "Bayero University, Kano",
  clinic_name: "University Clinic",
  address: "BUK Campus, Kano, Nigeria",
  phone: "",
  email: "clinic@buk.edu.ng",
  working_hours: "Monday – Friday 8:00 – 16:00",
};

export const SETTING_KEYS = Object.keys(DEFAULT_CLINIC_SETTINGS) as Array<keyof ClinicSettings>;

export const SETTING_LABEL: Record<keyof ClinicSettings, string> = {
  name: "University / organisation",
  clinic_name: "Clinic name",
  address: "Address",
  phone: "Phone",
  email: "Email",
  working_hours: "Working hours",
};

export const SETTING_MAX: Record<keyof ClinicSettings, number> = { name: 120, clinic_name: 120, address: 200, phone: 40, email: 120, working_hours: 200 };
