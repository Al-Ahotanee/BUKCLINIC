"use client";

import { useCallback, useEffect, useState } from "react";
import { Receipt, Search } from "lucide-react";
import { api } from "@/lib/api";
import { INVOICE_LABEL, naira, type InvoiceSummary } from "@/lib/billing-types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/dashboard/stat-card";
import { InvoiceSheet, type InvoiceTarget } from "./invoice-sheet";

const FILTERS = [["unpaid", "Unpaid"], ["paid", "Paid"], ["", "All"]] as const;

export function BillingPanel({ isAdmin }: { isAdmin: boolean }) {
  const [status, setStatus] = useState<string>("unpaid");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<InvoiceSummary[] | null>(null);
  const [open, setOpen] = useState<InvoiceTarget>(null);

  const load = useCallback(() => {
    api<{ invoices: InvoiceSummary[] }>(`/api/billing/invoices?status=${status}&q=${encodeURIComponent(q.trim())}`).then((r) => r.ok && setRows(r.data.invoices));
  }, [status, q]);
  useEffect(() => {
    const t = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map(([v, l]) => <Button key={l} size="sm" variant={status === v ? "default" : "outline"} onClick={() => { setRows(null); setStatus(v); }}>{l}</Button>)}
        <div className="relative ml-auto min-w-48 max-w-xs flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Invoice no, name, patient no…" className="h-10 pl-9" aria-label="Search invoices" />
        </div>
      </div>
      {rows === null ? <Skeleton className="h-40 rounded-xl" /> : rows.length === 0 ? (
        <EmptyState icon={Receipt} title="No invoices" desc="Create an invoice from the Check-in & queue page with the Bill button next to a visit." />
      ) : (
        <ul className="space-y-2">
          {rows.map((i) => (
            <li key={i.id}>
              <button className="flex w-full flex-wrap items-center gap-3 rounded-xl border bg-card p-3 text-left text-sm hover:bg-accent" onClick={() => setOpen({ invoiceId: i.id })}>
                <div className="min-w-0 flex-1"><p className="font-semibold">{i.patient_name} <span className="text-xs font-normal text-muted-foreground">{i.patient_no}</span></p><p className="font-mono text-xs text-muted-foreground">{i.invoice_no}</p></div>
                <span className="tabular-nums">{naira(i.total)}</span>
                {i.balance > 0 && i.status !== "waived" && i.status !== "void" && <span className="text-xs text-destructive">owes {naira(i.balance)}</span>}
                <Badge variant="secondary">{INVOICE_LABEL[i.status]}</Badge>
              </button>
            </li>
          ))}
        </ul>
      )}
      <InvoiceSheet target={open} isAdmin={isAdmin} onOpenChange={(o) => !o && setOpen(null)} onChanged={load} />
    </div>
  );
}
