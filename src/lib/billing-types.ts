// Shared (client + server safe) billing types and helpers. Money is Naira with 2 decimals.
export const naira = (n: number) => "₦" + n.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export const PAY_METHODS = ["cash", "pos", "transfer"] as const;
export type PayMethod = (typeof PAY_METHODS)[number];
export const PAY_LABEL: Record<PayMethod, string> = { cash: "Cash", pos: "POS", transfer: "Bank transfer" };
export type InvoiceStatus = "open" | "partial" | "paid" | "waived" | "void";
export const INVOICE_LABEL: Record<InvoiceStatus, string> = { open: "Unpaid", partial: "Part paid", paid: "Paid", waived: "Waived", void: "Void" };

export type InvoiceItem = { id: number; description: string; qty: number; unit_price: number; amount: number; source: "consultation" | "lab" | "drug" | "document" | "manual" };
export type Payment = { id: number; receipt_no: string; amount: number; method: PayMethod; reference: string | null; received_by_name: string | null; created_at: string };

export type InvoiceSummary = {
  id: number;
  invoice_no: string;
  visit_id: number | null;
  patient_id: number;
  patient_no: string;
  patient_name: string;
  status: InvoiceStatus;
  total: number; // after discount
  paid: number;
  balance: number;
  created_at: string;
};
export type InvoiceDetail = InvoiceSummary & { discount: number; subtotal: number; note: string | null; items: InvoiceItem[]; payments: Payment[]; phone: string | null; created_by_name: string | null };

export type Service = { id: number; name: string; category: string; price: number; active: boolean };
export const SERVICE_CATEGORIES = ["consultation", "lab", "procedure", "document", "other"] as const;
