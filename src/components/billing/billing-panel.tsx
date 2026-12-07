"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { INVOICE_LABEL, naira, type InvoiceSummary } from "@/lib/billing-types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/data-table";
import { InvoiceSheet, type InvoiceTarget } from "./invoice-sheet";

const FILTERS = [["unpaid", "Unpaid"], ["paid", "Paid"], ["", "All"]] as const;
const PAGE_SIZE = 10;

/** Invoice ledger: formal, paginated table (a busy clinic accumulates thousands of invoices). */
export function BillingPanel({ isAdmin }: { isAdmin: boolean }) {
  const [status, setStatus] = useState<string>("unpaid");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<InvoiceSummary[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<InvoiceTarget>(null);
  const seq = useRef(0);

  const load = useCallback(() => {
    const my = ++seq.current;
    api<{ invoices: InvoiceSummary[]; total: number }>(`/api/billing/invoices?status=${status}&q=${encodeURIComponent(q.trim())}&limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`).then((r) => {
      if (my !== seq.current) return;
      if (r.ok) { setRows(r.data.invoices); setTotal(r.data.total); }
      else { setRows([]); setTotal(0); }
    });
  }, [status, q, page]);

  useEffect(() => {
    const t = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  const columns: Column<InvoiceSummary>[] = [
    {
      key: "invoice_no",
      header: "Invoice",
      nowrap: true,
      sortValue: (i) => i.invoice_no,
      render: (i) => (
        <span>
          <span className="font-mono text-xs font-semibold">{i.invoice_no}</span>
          <span className="block text-[11px] text-muted-foreground">{i.created_at?.slice(0, 10) ?? ""}</span>
        </span>
      ),
    },
    {
      key: "patient",
      header: "Patient",
      width: "30%",
      sortValue: (i) => i.patient_name.toLowerCase(),
      render: (i) => (
        <span className="min-w-0">
          <span className="block truncate font-medium">{i.patient_name}</span>
          <span className="block font-mono text-[11px] text-muted-foreground">{i.patient_no}</span>
        </span>
      ),
    },
    { key: "total", header: "Total", align: "right", nowrap: true, sortValue: (i) => i.total, render: (i) => <span className="tabular-nums font-medium">{naira(i.total)}</span> },
    { key: "paid", header: "Paid", align: "right", nowrap: true, sortValue: (i) => i.paid, render: (i) => <span className="tabular-nums text-muted-foreground">{naira(i.paid)}</span> },
    {
      key: "balance",
      header: "Balance",
      align: "right",
      nowrap: true,
      sortValue: (i) => i.balance,
      render: (i) => <span className={`tabular-nums ${i.balance > 0 && i.status !== "waived" && i.status !== "void" ? "font-semibold text-destructive" : "text-muted-foreground"}`}>{naira(i.balance)}</span>,
    },
    {
      key: "status",
      header: "Status",
      align: "center",
      nowrap: true,
      sortValue: (i) => i.status,
      render: (i) => <Badge variant={i.status === "paid" ? "secondary" : i.status === "open" || i.status === "partial" ? "outline" : "secondary"} className="capitalize">{INVOICE_LABEL[i.status]}</Badge>,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map(([v, l]) => (
          <Button key={l} size="sm" variant={status === v ? "default" : "outline"} onClick={() => { setRows(null); setStatus(v); setPage(0); }}>{l}</Button>
        ))}
      </div>
      <DataTable<InvoiceSummary>
        label="Invoices"
        columns={columns}
        rows={rows}
        getRowKey={(i) => i.id}
        loading={rows === null}
        minWidth="780px"
        emptyTitle="No invoices"
        emptyDesc="Create an invoice from the Check-in & queue page with the Bill button next to a visit."
        search={{ value: q, onChange: (v) => { setQ(v); setPage(0); }, placeholder: "Invoice no, name, patient no…", label: "Search invoices" }}
        server={{ page, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)), total, onPageChange: setPage }}
        onRowClick={(i) => setOpen({ invoiceId: i.id })}
      />
      <InvoiceSheet target={open} isAdmin={isAdmin} onOpenChange={(o) => !o && setOpen(null)} onChanged={load} />
    </div>
  );
}
