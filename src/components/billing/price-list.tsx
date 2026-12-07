"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { SERVICE_CATEGORIES, naira, type Service } from "@/lib/billing-types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";

/** Administrator's price list (formal, paginated table). Changing a price does not change invoices that already exist. */
export function PriceList() {
  const [rows, setRows] = useState<Service[] | null>(null);
  const [edit, setEdit] = useState<Record<number, string>>({});
  const [add, setAdd] = useState({ name: "", category: "other", price: "" });
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api<{ services: Service[] }>("/api/billing/services").then((r) => r.ok && setRows(r.data.services));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function save(s: Service, body: Record<string, unknown>) {
    const r = await api(`/api/billing/services/${s.id}`, { method: "PATCH", body });
    if (!r.ok) return toast.error(r.error);
    toast.success("Saved");
    setEdit((e) => { const n = { ...e }; delete n[s.id]; return n; });
    load();
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await api("/api/billing/services", { method: "POST", body: { name: add.name, category: add.category, price: Number(add.price) } });
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    setAdd({ name: "", category: "other", price: "" });
    load();
  }

  const columns: Column<Service>[] = [
    { key: "name", header: "Service", sortable: true, sortValue: (s) => s.name.toLowerCase(), render: (s) => <span className={`font-medium ${s.active ? "" : "text-muted-foreground line-through"}`}>{s.name}</span> },
    { key: "category", header: "Category", sortable: true, sortValue: (s) => s.category, render: (s) => <Badge variant="outline" className="capitalize">{s.category}</Badge> },
    {
      key: "price",
      header: "Price",
      align: "right",
      sortable: true,
      sortValue: (s) => s.price,
      render: (s) =>
        edit[s.id] === undefined ? (
          <span className="tabular-nums">{naira(s.price)}</span>
        ) : (
          <Input className="h-8 w-28" inputMode="decimal" value={edit[s.id]} onChange={(e) => setEdit({ ...edit, [s.id]: e.target.value })} aria-label={`Price for ${s.name}`} />
        ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      nowrap: true,
      render: (s) => (
        <span className="inline-flex items-center gap-1.5">
          {edit[s.id] === undefined
            ? <Button size="sm" variant="outline" onClick={() => setEdit({ ...edit, [s.id]: String(s.price) })}>Edit price</Button>
            : <Button size="sm" onClick={() => save(s, { price: Number(edit[s.id]) })}>Save</Button>}
          <Button size="sm" variant="ghost" onClick={() => save(s, { active: !s.active })}>{s.active ? "Retire" : "Restore"}</Button>
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">These are placeholder prices. Set the clinic&apos;s real tariff here. Lab tests and consultation types are charged automatically by exact name. Drug prices are set in Drug stock.</p>
      <form onSubmit={create} className="flex flex-wrap gap-2 rounded-xl border bg-card p-3">
        <Input className="min-w-48 flex-1" placeholder="New service name" value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} required />
        <select value={add.category} onChange={(e) => setAdd({ ...add, category: e.target.value })} className="h-10 rounded-md border bg-background px-2 text-sm" aria-label="Category">{SERVICE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
        <Input className="w-28" inputMode="decimal" placeholder="Price ₦" value={add.price} onChange={(e) => setAdd({ ...add, price: e.target.value })} required />
        <Button type="submit" disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}</Button>
      </form>
      <DataTable<Service>
        label="Service price list"
        columns={columns}
        rows={rows}
        getRowKey={(s) => s.id}
        loading={rows === null}
        defaultPageSize={10}
        minWidth="560px"
        searchPlaceholder="Search service…"
        clientFilter={(s, term) => s.name.toLowerCase().includes(term) || s.category.includes(term)}
        emptyTitle="No services yet"
        emptyDesc="Add the clinic's tariff items above."
      />
    </div>
  );
}
