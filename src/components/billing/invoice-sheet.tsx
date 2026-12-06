"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus, Printer, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { INVOICE_LABEL, PAY_LABEL, PAY_METHODS, naira, type InvoiceDetail, type PayMethod } from "@/lib/billing-types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { BillingPrintDialog, type PrintTarget } from "./invoice-print";

export type InvoiceTarget = { invoiceId: number } | { visitId: number; patientName: string } | null;

const when = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const STATUS_CLS: Record<string, string> = { open: "bg-amber-500 text-white", partial: "bg-sky-600 text-white", paid: "bg-emerald-600 text-white", waived: "bg-muted text-foreground", void: "bg-destructive text-white" };

/** One invoice: items, discount, payments. Opens by invoice id, or by visit (creates the invoice from the visit's charges if it does not exist). */
export function InvoiceSheet({ target, onOpenChange, isAdmin, onChanged }: { target: InvoiceTarget; onOpenChange: (o: boolean) => void; isAdmin: boolean; onChanged?: () => void }) {
  const [print, setPrint] = useState<PrintTarget>(null);
  return (
    <>
      <Sheet open={!!target} onOpenChange={onOpenChange}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          <SheetHeader><SheetTitle>Invoice</SheetTitle><SheetDescription>{target && "patientName" in target ? target.patientName : "Charges, discount and payments"}</SheetDescription></SheetHeader>
          {target && <InvoiceBody key={JSON.stringify(target)} target={target} isAdmin={isAdmin} onChanged={onChanged} onPrint={setPrint} />}
        </SheetContent>
      </Sheet>
      <BillingPrintDialog target={print} onOpenChange={(o) => !o && setPrint(null)} />
    </>
  );
}

function InvoiceBody({ target, isAdmin, onChanged, onPrint }: { target: NonNullable<InvoiceTarget>; isAdmin: boolean; onChanged?: () => void; onPrint: (t: PrintTarget) => void }) {
  const [inv, setInv] = useState<InvoiceDetail | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [item, setItem] = useState({ description: "", qty: "1", price: "" });
  const [pay, setPay] = useState<{ amount: string; method: PayMethod; reference: string }>({ amount: "", method: "cash", reference: "" });
  const [reason, setReason] = useState("");
  const [discount, setDiscount] = useState("");

  const apply = useCallback((i: InvoiceDetail) => {
    setInv(i);
    setPay((p) => ({ ...p, amount: i.balance > 0 ? String(i.balance) : "" }));
    setDiscount(String(i.discount));
    onChanged?.();
  }, [onChanged]);

  useEffect(() => {
    let live = true;
    (async () => {
      let id = "invoiceId" in target ? target.invoiceId : 0;
      if (!id && "visitId" in target) {
        const c = await api<{ id: number }>("/api/billing/invoices", { method: "POST", body: { visit_id: target.visitId } });
        // 409 means it already exists; the API returns its id in the body.
        id = c.ok ? c.data.id : ((c as unknown as { data?: { id?: number } }).data?.id ?? 0);
        if (!id) {
          const l = await api<{ invoices: Array<{ id: number }> }>(`/api/billing/invoices?visit_id=${target.visitId}`);
          id = l.ok ? (l.data.invoices[0]?.id ?? 0) : 0;
        }
        if (!id) return live && setErr(c.ok ? "Could not open the invoice" : c.error);
      }
      const r = await api<{ invoice: InvoiceDetail }>(`/api/billing/invoices/${id}`);
      if (!live) return;
      if (r.ok) apply(r.data.invoice);
      else setErr(r.error);
    })();
    return () => { live = false; };
  }, [target, apply]);

  async function patch(body: Record<string, unknown>, ok?: string) {
    if (!inv) return;
    setBusy(true);
    const r = await api<{ invoice: InvoiceDetail }>(`/api/billing/invoices/${inv.id}`, { method: "PATCH", body });
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    if (ok) toast.success(ok);
    apply(r.data.invoice);
  }

  async function takePayment(e: React.FormEvent) {
    e.preventDefault();
    if (!inv) return;
    setBusy(true);
    const r = await api<{ invoice: InvoiceDetail }>(`/api/billing/invoices/${inv.id}/payments`, { method: "POST", body: { amount: Number(pay.amount), method: pay.method, reference: pay.reference } });
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    toast.success("Payment recorded");
    setPay({ amount: "", method: "cash", reference: "" });
    apply(r.data.invoice);
  }

  if (err) return <p className="p-4 text-sm text-destructive">{err}</p>;
  if (!inv) return <div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  const closed = inv.status === "void" || inv.status === "waived";

  return (
    <div className="space-y-4 p-4 pt-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><p className="font-mono text-sm font-bold">{inv.invoice_no}</p><p className="text-xs text-muted-foreground">{inv.patient_name} · {inv.patient_no} · {when(inv.created_at)}</p></div>
        <div className="flex items-center gap-2">
          <Badge className={STATUS_CLS[inv.status]}>{INVOICE_LABEL[inv.status]}</Badge>
          <Button type="button" size="sm" variant="outline" onClick={() => onPrint({ invoiceId: inv.id })} aria-label="Print invoice">
            <Printer className="h-3.5 w-3.5" /> Print
          </Button>
        </div>
      </div>

      <table className="w-full text-sm">
        <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="py-1 font-medium">Item</th><th className="font-medium">Qty</th><th className="text-right font-medium">Price</th><th className="text-right font-medium">Amount</th><th /></tr></thead>
        <tbody>
          {inv.items.map((i) => (
            <tr key={i.id} className="border-b last:border-0">
              <td className="py-1.5">{i.description}</td><td>{i.qty}</td><td className="text-right tabular-nums">{naira(i.unit_price)}</td><td className="text-right tabular-nums">{naira(i.amount)}</td>
              <td className="w-8 text-right">{!closed && inv.paid === 0 && <button aria-label={`Remove ${i.description}`} className="text-muted-foreground hover:text-destructive" onClick={() => patch({ action: "remove_item", item_id: i.id })}><Trash2 className="h-3.5 w-3.5" /></button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="space-y-1 rounded-lg bg-muted/40 p-3 text-sm">
        <Row k="Subtotal" v={naira(inv.subtotal)} />
        {inv.discount > 0 && <Row k="Discount" v={`− ${naira(inv.discount)}`} />}
        <Row k="Total" v={naira(inv.total)} bold />
        <Row k="Paid" v={naira(inv.paid)} />
        <Row k="Balance" v={naira(inv.balance)} bold />
      </div>
      {inv.note && <p className="text-xs text-muted-foreground">Note: {inv.note}</p>}

      {!closed && (
        <div className="space-y-2 rounded-lg border p-3">
          <p className="text-xs font-semibold">Add a charge</p>
          <div className="flex flex-wrap gap-2">
            <Input className="min-w-40 flex-1" placeholder="Description" value={item.description} onChange={(e) => setItem({ ...item, description: e.target.value })} />
            <Input className="w-16" inputMode="numeric" value={item.qty} onChange={(e) => setItem({ ...item, qty: e.target.value })} aria-label="Quantity" />
            <Input className="w-28" inputMode="decimal" placeholder="Price ₦" value={item.price} onChange={(e) => setItem({ ...item, price: e.target.value })} />
            <Button type="button" size="sm" disabled={busy} onClick={async () => { await patch({ action: "add_item", description: item.description, qty: Number(item.qty), unit_price: Number(item.price) }); setItem({ description: "", qty: "1", price: "" }); }}><Plus className="h-4 w-4" /></Button>
          </div>
          {inv.visit_id && inv.paid === 0 && <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => patch({ action: "refresh" }, "Charges refreshed from the visit")}><RefreshCw className="mr-1.5 h-3.5 w-3.5" />Refresh charges from visit</Button>}
        </div>
      )}

      {inv.payments.length > 0 && (
        <div>
          <p className="mb-1 text-xs font-semibold">Payments</p>
          <ul className="space-y-1 text-sm">{inv.payments.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 rounded-md border p-2">
              <span className="min-w-0">{p.receipt_no} · {PAY_LABEL[p.method]}{p.reference ? ` (${p.reference})` : ""}<span className="block text-xs text-muted-foreground">{when(p.created_at)}{p.received_by_name ? ` · ${p.received_by_name}` : ""}</span></span>
              <span className="flex shrink-0 items-center gap-2"><b className="tabular-nums">{naira(p.amount)}</b>
                <button aria-label={`Print receipt ${p.receipt_no}`} className="text-muted-foreground hover:text-primary" onClick={() => onPrint({ invoiceId: inv.id, paymentId: p.id })}><Printer className="h-3.5 w-3.5" /></button>
              </span>
            </li>
          ))}</ul>
        </div>
      )}

      {!closed && inv.balance > 0 && (
        <form onSubmit={takePayment} className="space-y-2 rounded-lg border border-primary/40 p-3">
          <p className="text-xs font-semibold">Take payment</p>
          <div className="flex flex-wrap gap-2">
            <Input className="w-32" inputMode="decimal" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} aria-label="Amount" required />
            <select value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value as PayMethod })} className="h-10 rounded-md border bg-background px-2 text-sm" aria-label="Method">{PAY_METHODS.map((m) => <option key={m} value={m}>{PAY_LABEL[m]}</option>)}</select>
            {pay.method !== "cash" && <Input className="min-w-32 flex-1" placeholder="POS / transfer reference" value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} required />}
          </div>
          <Button type="submit" disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Record payment</Button>
        </form>
      )}

      {isAdmin && (
        <div className="space-y-2 rounded-lg border border-dashed p-3">
          <p className="text-xs font-semibold text-muted-foreground">Administrator</p>
          {!closed && (
            <div className="flex flex-wrap items-center gap-2">
              <Input className="w-28" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} aria-label="Discount" />
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => patch({ action: "set_discount", discount: Number(discount) }, "Discount saved")}>Set discount</Button>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {!closed && <Input className="min-w-40 flex-1" placeholder="Reason (required to waive / void)" value={reason} onChange={(e) => setReason(e.target.value)} />}
            {!closed && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => patch({ action: "waive", note: reason }, "Invoice waived")}>Waive</Button>}
            {!closed && <Button type="button" size="sm" variant="destructiveOutline" disabled={busy} onClick={() => patch({ action: "void", note: reason }, "Invoice voided")}>Void</Button>}
            {closed && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => patch({ action: "reopen" }, "Invoice reopened")}>Reopen</Button>}
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return <p className={`flex justify-between ${bold ? "font-bold" : ""}`}><span>{k}</span><span className="tabular-nums">{v}</span></p>;
}
