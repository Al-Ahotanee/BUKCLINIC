// Shared (client + server safe) types for the pharmacy formulary and stock.
export type Drug = {
  id: number;
  name: string;
  form: string | null;
  reorder_level: number;
  active: boolean;
  unit_price: number; // Naira per unit; 0 = not charged automatically
  stock: number; // units on hand (0 for roles that may not see quantities: use in_stock)
  in_stock: boolean;
};

export type StockAlerts = {
  low: Array<{ id: number; name: string; stock: number; reorder_level: number }>;
  expiring: Array<{ drug_id: number; name: string; batch_no: string | null; expiry_date: string; days_left: number }>;
};

export type StockMovement = {
  id: number;
  kind: "receive" | "dispense" | "adjust";
  qty: number;
  batch_no: string | null;
  expiry_date: string | null;
  note: string | null;
  user_name: string | null;
  created_at: string;
};

/** One dispensed line: which formulary drug and how many units left the shelf. */
export type DispenseLine = { drug_id: number; qty: number };

export const DRUG_FORMS = ["tablet", "capsule", "syrup", "suspension", "injection", "infusion", "cream", "ointment", "lotion", "drops", "inhaler", "sachet", "paint", "other"] as const;
