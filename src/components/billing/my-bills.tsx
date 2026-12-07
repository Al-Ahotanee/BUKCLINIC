"use client";

import { useEffect, useState } from "react";
import { Eye, Loader2, Receipt, Wallet } from "lucide-react";
import { api } from "@/lib/api";
import { INVOICE_LABEL, naira, type InvoiceSummary } from "@/lib/billing-types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, StatCard } from "@/components/dashboard/stat-card";
import { DataTable } from "@/components/ui/data-table";
import { BillingPrintDialog, type PrintTarget } from "./invoice-print";

const STATUS_CLS: Record<string, string> = { open: "bg-amber-500 text-white", partial: "bg-sky-600 text-white", paid: "bg-emerald-600 text-white", waived: "bg-muted text-foreground" };
const when = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));

/** Patient portal: read-only list of my clinic bills; view / print an invoice or a receipt. */
export function MyBills() {
  const [rows, setRows] = useState<InvoiceSummary[] | null>(null);
  const [err, setErr] = useState("");
  const [print, setPrint] = useState<PrintTarget>(null);

  useEffect(() => {
    let live = true;
    api<{ invoices: InvoiceSummary[] }>("/api/patients/me/invoices").then((r) => {
      if (live) {
        if (r.ok) setRows(r.data.invoices);
        else setErr(r.error);
      }
    });
    return () => {
      live = false;
    };
  }, []);

  if (err) return <p className="text-sm text-destructive">{err}</p>;
  if (!rows) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;

  const outstanding = rows.filter((i) => i.status === "open" || i.status === "partial").reduce((s, i) => s + i.balance, 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={Receipt} label="Invoices" value={rows.length} tone="neutral" />
        <StatCard icon={Wallet} label="Bills pending payment" value={rows.filter((i) => i.status === "open" || i.status === "partial").length} />
        <StatCard icon={Wallet} label="Outstanding balance" value={naira(Math.round(outstanding * 100) / 100)} tone="red" />
        <StatCard icon={Receipt} label="Fully paid bills" value={rows.filter((i) => i.status === "paid" || i.status === "waived").length} tone="neutral" />
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={Receipt} title="No bills yet" desc="Invoices for your clinic visits will appear here." />
      ) : (
        <DataTable<InvoiceSummary>
          label="My clinic bills"
          columns={[
            { key: "invoice_no", header: "Invoice", nowrap: true, sortValue: (i) => i.invoice_no, render: (i) => <span className="font-mono text-xs font-semibold">{i.invoice_no}</span> },
            { key: "created_at", header: "Date", nowrap: true, sortValue: (i) => i.created_at, render: (i) => <span className="text-muted-foreground">{when(i.created_at)}</span> },
            { key: "visit", header: "Visit", align: "center", render: (i) => (i.visit_id ? <span className="tabular-nums text-muted-foreground">#{i.visit_id}</span> : "—") },
            { key: "status", header: "Status", align: "center", sortValue: (i) => i.status, render: (i) => <Badge className={STATUS_CLS[i.status] ?? ""}>{INVOICE_LABEL[i.status]}</Badge> },
            { key: "total", header: "Total", align: "right", sortable: true, sortValue: (i) => i.total, render: (i) => <span className="font-semibold tabular-nums">{naira(i.total)}</span> },
            { key: "paid", header: "Paid", align: "right", sortable: true, sortValue: (i) => i.paid, render: (i) => <span className="tabular-nums text-muted-foreground">{naira(i.paid)}</span> },
            { key: "balance", header: "Due", align: "right", sortable: true, sortValue: (i) => i.balance, render: (i) => <span className={`tabular-nums ${i.balance > 0 ? "font-semibold text-destructive" : "text-muted-foreground"}`}>{naira(i.balance)}</span> },
            { key: "actions", header: "", align: "right", nowrap: true, render: (i) => <Button type="button" variant="outline" size="sm" onClick={() => setPrint({ invoiceId: i.id })}><Eye className="mr-1.5 h-3.5 w-3.5" /> View</Button> },
          ]}
          rows={rows}
          getRowKey={(i) => i.id}
          defaultPageSize={10}
          minWidth="760px"
          emptyTitle="No bills yet"
        />
      )}

      <p className="text-xs text-muted-foreground">
        Clinic tariffs are set by the administrator. If a bill looks wrong, ask at the records desk — charges can be corrected there.
        Pay at the records desk (cash, POS or bank transfer) and keep the receipt you are given.
      </p>

      <BillingPrintDialog target={print} onOpenChange={(o) => !o && setPrint(null)} />
    </div>
  );
}
