"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { SERVICE_CATEGORIES, naira, type Service } from "@/lib/billing-types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

/** Administrator's price list. Changing a price does not change invoices that already exist. */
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

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">These are placeholder prices. Set the clinic&apos;s real tariff here. Lab tests and consultation types are charged automatically by exact name. Drug prices are set in Drug stock.</p>
      <form onSubmit={create} className="flex flex-wrap gap-2 rounded-xl border p-3">
        <Input className="min-w-48 flex-1" placeholder="New service name" value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} required />
        <select value={add.category} onChange={(e) => setAdd({ ...add, category: e.target.value })} className="h-10 rounded-md border bg-background px-2 text-sm" aria-label="Category">{SERVICE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
        <Input className="w-28" inputMode="decimal" placeholder="Price ₦" value={add.price} onChange={(e) => setAdd({ ...add, price: e.target.value })} required />
        <Button type="submit" disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}</Button>
      </form>
      {rows === null ? <Skeleton className="h-64 rounded-xl" /> : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead className="bg-muted/50 text-xs uppercase text-muted-foreground"><tr><th className="p-2.5">Service</th><th className="p-2.5">Category</th><th className="p-2.5">Price</th><th className="p-2.5 text-right">Actions</th></tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id} className={`border-t ${s.active ? "" : "opacity-50"}`}>
                  <td className="p-2.5 font-medium">{s.name}</td><td className="p-2.5 capitalize text-muted-foreground">{s.category}</td>
                  <td className="p-2.5">{edit[s.id] === undefined ? <span className="tabular-nums">{naira(s.price)}</span> : <Input className="h-8 w-28" inputMode="decimal" value={edit[s.id]} onChange={(e) => setEdit({ ...edit, [s.id]: e.target.value })} aria-label={`Price for ${s.name}`} />}</td>
                  <td className="whitespace-nowrap p-2.5 text-right">
                    {edit[s.id] === undefined ? <Button size="sm" variant="outline" className="mr-1.5" onClick={() => setEdit({ ...edit, [s.id]: String(s.price) })}>Edit price</Button> : <Button size="sm" className="mr-1.5" onClick={() => save(s, { price: Number(edit[s.id]) })}>Save</Button>}
                    <Button size="sm" variant="ghost" onClick={() => save(s, { active: !s.active })}>{s.active ? "Retire" : "Restore"}</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
