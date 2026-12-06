"use client";

import { useEffect, useState } from "react";
import { Loader2, Printer } from "lucide-react";
import { api } from "@/lib/api";
import { INVOICE_LABEL, PAY_LABEL, naira, type InvoiceDetail, type Payment } from "@/lib/billing-types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Letterhead } from "@/components/consultation/letterhead";

const SHEET = "rx-print-area relative mx-auto w-full max-w-[794px] overflow-hidden bg-white p-6 text-[13px] leading-relaxed text-slate-900 shadow-sm ring-1 ring-slate-200 sm:p-10";

const when = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));

function Field({ label, value }: { label: string; value: string }) {
  return (
    <p>
      <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</span>
      <span className="font-semibold">{value}</span>
    </p>
  );
}

function Row({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <p className={`flex justify-between ${bold ? "font-bold" : ""}`}>
      <span>{k}</span>
      <span className="tabular-nums">{v}</span>
    </p>
  );
}

/** Full-page printable clinic invoice. */
export function InvoicePrintSheet({ inv }: { inv: InvoiceDetail }) {
  return (
    <article className={SHEET} aria-label={`Invoice ${inv.invoice_no}`}>
      <Letterhead title="Invoice" numberLabel="Invoice No." number={inv.invoice_no} />
      <section className="mt-5 grid gap-x-8 gap-y-2 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
        <Field label="Patient" value={inv.patient_name} />
        <Field label="Patient No." value={inv.patient_no} />
        {inv.phone && <Field label="Phone" value={inv.phone} />}
        <Field label="Date issued" value={when(inv.created_at)} />
        <Field label="Invoice status" value={INVOICE_LABEL[inv.status]} />
        <Field label="Visit" value={inv.visit_id ? `Visit #${inv.visit_id}` : "—"} />
      </section>

      <table className="mt-5 w-full text-[13px]">
        <thead>
          <tr className="border-b-2 border-slate-300 text-left text-[10px] uppercase tracking-wider text-slate-500">
            <th className="py-2">Description</th>
            <th className="py-2 text-right">Qty</th>
            <th className="py-2 text-right">Unit price</th>
            <th className="py-2 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {inv.items.map((i) => (
            <tr key={i.id} className="border-b border-slate-200">
              <td className="py-2">{i.description}</td>
              <td className="py-2 text-right tabular-nums">{i.qty}</td>
              <td className="py-2 text-right tabular-nums">{naira(i.unit_price)}</td>
              <td className="py-2 text-right font-medium tabular-nums">{naira(i.amount)}</td>
            </tr>
          ))}
          {inv.items.length === 0 && (
            <tr><td colSpan={4} className="py-4 text-center text-slate-500">No charges on this invoice.</td></tr>
          )}
        </tbody>
      </table>

      <div className="ml-auto mt-4 w-full max-w-[320px] space-y-1 text-[13px]">
        <Row k="Subtotal" v={naira(inv.subtotal)} />
        {inv.discount > 0 && <Row k="Discount" v={`− ${naira(inv.discount)}`} />}
        <Row k="Total" v={naira(inv.total)} bold />
        <Row k="Paid" v={naira(inv.paid)} />
        <Row k="Balance" v={naira(inv.balance)} bold />
      </div>

      {inv.payments.length > 0 && (
        <section className="mt-5">
          <h3 className="text-[11px] font-bold uppercase tracking-widest text-[#0A5C73]">Payments</h3>
          <table className="mt-1 w-full text-[12.5px]">
            <thead>
              <tr className="border-b border-slate-300 text-left text-[10px] uppercase tracking-wider text-slate-500">
                <th className="py-1.5">Receipt No.</th><th className="py-1.5">Date</th><th className="py-1.5">Method</th><th className="py-1.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {inv.payments.map((p) => (
                <tr key={p.id} className="border-b border-slate-200">
                  <td className="py-1.5 font-mono text-[12px]">{p.receipt_no}</td>
                  <td className="py-1.5">{when(p.created_at)}</td>
                  <td className="py-1.5">{PAY_LABEL[p.method]}{p.reference ? ` (${p.reference})` : ""}</td>
                  <td className="py-1.5 text-right tabular-nums">{naira(p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {inv.note && <p className="mt-3 text-[12px] text-slate-600">Note: {inv.note}</p>}

      <footer className="mt-10 flex flex-wrap items-end justify-between gap-6 border-t border-slate-300 pt-4">
        <p className="max-w-[380px] text-[11px] leading-snug text-slate-500">
          Amounts are in Nigerian Naira. Please keep this invoice for your records. Queries: BUK Clinic records desk.
          {inv.created_by_name ? ` Prepared by ${inv.created_by_name}.` : ""}
        </p>
        <div className="min-w-[200px] text-center">
          <p className="font-[cursive] text-xl italic text-[#0A5C73]">{inv.created_by_name || "Clinic staff"}</p>
          <div className="mt-1 border-t border-slate-700 pt-1">
            <p className="text-sm font-semibold">BUK Clinic</p>
            <p className="text-[11px] text-slate-500">Records desk</p>
          </div>
        </div>
      </footer>
    </article>
  );
}

/** Printable payment receipt: one payment of an invoice, with the running balance after it. */
export function ReceiptPrintSheet({ inv, payment, balanceAfter }: { inv: InvoiceDetail; payment: Payment; balanceAfter: number }) {
  return (
    <article className={SHEET} aria-label={`Receipt ${payment.receipt_no}`}>
      <Letterhead title="Receipt" numberLabel="Receipt No." number={payment.receipt_no} />
      <section className="mt-5 grid gap-x-8 gap-y-2 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
        <Field label="Received from" value={inv.patient_name} />
        <Field label="Patient No." value={inv.patient_no} />
        <Field label="Invoice" value={inv.invoice_no} />
        <Field label="Date received" value={when(payment.created_at)} />
      </section>

      <div className="mt-6 rounded-lg border border-slate-200 p-5 text-center">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">Amount received</p>
        <p className="mt-1 text-3xl font-extrabold tabular-nums text-[#0A5C73]">{naira(payment.amount)}</p>
        <p className="mt-1 text-[12px] text-slate-600">
          Paid by {PAY_LABEL[payment.method].toLowerCase()}{payment.reference ? ` · Reference: ${payment.reference}` : ""}
        </p>
      </div>

      <div className="mt-4 space-y-1 text-[13px]">
        <Row k="Invoice total" v={naira(inv.total)} />
        <Row k={`This payment (${payment.receipt_no})`} v={naira(payment.amount)} />
        <Row k="Balance after this payment" v={naira(balanceAfter)} bold />
      </div>

      <p className="mt-4 text-[12px] text-slate-600">
        {balanceAfter <= 0.001 ? "This invoice is fully settled. Thank you." : "Balance is payable at the records desk."}
      </p>

      <footer className="mt-12 flex flex-wrap items-end justify-between gap-6 border-t border-slate-300 pt-4">
        <p className="max-w-[380px] text-[11px] leading-snug text-slate-500">
          This receipt is proof of payment for the invoice above. Amounts are in Nigerian Naira. Keep it for your records.
        </p>
        <div className="min-w-[200px] text-center">
          <p className="font-[cursive] text-xl italic text-[#0A5C73]">{payment.received_by_name || "Clinic staff"}</p>
          <div className="mt-1 border-t border-slate-700 pt-1">
            <p className="text-sm font-semibold">{payment.received_by_name || "BUK Clinic staff"}</p>
            <p className="text-[11px] text-slate-500">Records desk · BUK Clinic</p>
          </div>
        </div>
      </footer>
    </article>
  );
}

export type PrintTarget = { invoiceId: number; paymentId?: number } | null;

/** Loads an invoice and shows the printable invoice, or a single payment receipt when paymentId is given. */
export function BillingPrintDialog({ target, onOpenChange }: { target: PrintTarget; onOpenChange: (v: boolean) => void }) {
  const [state, setState] = useState<{ key: string; inv?: InvoiceDetail; error?: string }>({ key: "" });
  const key = target ? `${target.invoiceId}-${target.paymentId ?? ""}` : "";

  useEffect(() => {
    if (!target) return;
    let live = true;
    api<{ invoice: InvoiceDetail }>(`/api/billing/invoices/${target.invoiceId}`).then((r) => {
      if (live) setState(r.ok ? { key, inv: r.data.invoice } : { key, error: r.error });
    });
    return () => {
      live = false;
    };
  }, [target, key]);

  const inv = state.key === key ? state.inv : undefined;
  const error = state.key === key ? state.error : undefined;
  const payment = inv && target?.paymentId ? inv.payments.find((p) => p.id === target.paymentId) : undefined;

  // Running balance after a given payment (payments are ordered oldest first).
  const balanceAfter = (inv: InvoiceDetail, p: Payment) => {
    let run = inv.total;
    for (const q of inv.payments) {
      run = Math.round((run - q.amount) * 100) / 100;
      if (q.id === p.id) break;
    }
    return Math.max(run, 0);
  };

  return (
    <Dialog open={!!target} onOpenChange={onOpenChange}>
      <DialogContent className="rx-dialog max-h-[92vh] w-[96vw] max-w-[860px] overflow-y-auto bg-slate-100 p-3 dark:bg-slate-900 sm:p-5">
        <DialogHeader className="rx-hide-print">
          <DialogTitle>{target?.paymentId ? "Payment receipt" : "Invoice"}</DialogTitle>
          <DialogDescription>Use Print, then choose “Save as PDF” as the destination to keep a copy.</DialogDescription>
        </DialogHeader>
        <div className="rx-hide-print flex justify-end">
          <Button size="sm" disabled={!inv} onClick={() => window.print()}>
            <Printer className="mr-1.5 h-4 w-4" /> Print / Save as PDF
          </Button>
        </div>
        {inv ? (
          payment ? (
            <ReceiptPrintSheet inv={inv} payment={payment} balanceAfter={balanceAfter(inv, payment)} />
          ) : (
            <InvoicePrintSheet inv={inv} />
          )
        ) : error ? (
          <p className="py-10 text-center text-sm text-destructive">{error}</p>
        ) : (
          <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
        )}
      </DialogContent>
    </Dialog>
  );
}
