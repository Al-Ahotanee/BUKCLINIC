"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, History, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { DRUG_FORMS, type Drug, type StockAlerts, type StockMovement } from "@/lib/pharmacy-types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DataTable } from "@/components/ui/data-table";

type Action = { drug: Drug; kind: "receive" | "adjust" } | null;

/** Pharmacy formulary and stock ledger: receive deliveries, adjust after stock-take, see alerts and history. */
export function StockPanel() {
  const [drugs, setDrugs] = useState<Drug[] | null>(null);
  const [alerts, setAlerts] = useState<StockAlerts | null>(null);
  const [action, setAction] = useState<Action>(null);
  const [history, setHistory] = useState<{ drug: Drug; rows: StockMovement[] } | null>(null);
  const [adding, setAdding] = useState(false);
  const [priceFor, setPriceFor] = useState<Drug | null>(null);

  const load = useCallback(() => {
    api<{ drugs: Drug[] }>("/api/pharmacy/drugs?all=1").then((r) => r.ok && setDrugs(r.data.drugs));
    api<StockAlerts>("/api/pharmacy/stock").then((r) => r.ok && setAlerts(r.data));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function openHistory(drug: Drug) {
    const r = await api<{ movements: StockMovement[] }>(`/api/pharmacy/stock?drug_id=${drug.id}`);
    if (r.ok) setHistory({ drug, rows: r.data.movements });
  }

  return (
    <div className="space-y-4">
      {alerts && (alerts.low.length > 0 || alerts.expiring.length > 0) && (
        <div className="grid gap-3 md:grid-cols-2">
          {alerts.low.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-700 dark:bg-amber-950/30">
              <p className="mb-1 flex items-center gap-1.5 font-semibold"><AlertTriangle className="h-4 w-4" /> Low or out of stock ({alerts.low.length})</p>
              <p className="text-xs text-muted-foreground">{alerts.low.slice(0, 8).map((l) => `${l.name} (${l.stock})`).join(" · ")}{alerts.low.length > 8 ? " …" : ""}</p>
            </div>
          )}
          {alerts.expiring.length > 0 && (
            <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm">
              <p className="mb-1 flex items-center gap-1.5 font-semibold text-destructive"><AlertTriangle className="h-4 w-4" /> Expiring within 90 days ({alerts.expiring.length})</p>
              <p className="text-xs text-muted-foreground">{alerts.expiring.slice(0, 6).map((e) => `${e.name} batch ${e.batch_no ?? "—"}: ${e.days_left < 0 ? "EXPIRED" : e.days_left + " d"}`).join(" · ")}</p>
            </div>
          )}
        </div>
      )}

      <DataTable<Drug>
          label="Drug formulary and stock"
          loading={drugs === null}
          columns={[
            { key: "name", header: "Drug", width: "30%", sortable: true, sortValue: (d) => d.name.toLowerCase(), render: (d) => <span className="font-medium">{d.name}</span> },
            { key: "stock", header: "On hand", align: "right", sortable: true, sortValue: (d) => d.stock, render: (d) => <span className="tabular-nums font-medium">{d.stock}</span> },
            { key: "reorder_level", header: "Re-order at", align: "right", sortable: true, sortValue: (d) => d.reorder_level, render: (d) => <span className="tabular-nums text-muted-foreground">{d.reorder_level}</span> },
            { key: "unit_price", header: "Price ₦", align: "right", sortable: true, sortValue: (d) => d.unit_price, render: (d) => <button className="underline decoration-dotted underline-offset-4 tabular-nums" onClick={() => setPriceFor(d)} aria-label={`Set price for ${d.name}`}>{d.unit_price > 0 ? d.unit_price.toLocaleString() : "set"}</button> },
            { key: "status", header: "Status", align: "center", render: (d) => (d.stock <= 0 ? <Badge variant="destructive">Out</Badge> : d.stock <= d.reorder_level ? <Badge className="bg-amber-500 text-white hover:bg-amber-500">Low</Badge> : <Badge variant="secondary">OK</Badge>) },
            {
              key: "actions",
              header: "Actions",
              align: "right",
              nowrap: true,
              render: (d) => (
                <span className="inline-flex items-center gap-1">
                  <Button size="sm" variant="outline" onClick={() => setAction({ drug: d, kind: "receive" })}>Receive</Button>
                  <Button size="sm" variant="ghost" onClick={() => setAction({ drug: d, kind: "adjust" })}>Adjust</Button>
                  <Button size="icon" variant="ghost" aria-label="Stock history" onClick={() => openHistory(d)}><History className="h-4 w-4" /></Button>
                </span>
              ),
            },
          ]}
          rows={drugs}
          getRowKey={(d) => d.id}
          defaultPageSize={10}
          minWidth="720px"
          clientFilter={(d, term) => d.name.toLowerCase().includes(term)}
          searchPlaceholder="Search drug…"
          emptyTitle="No drugs found"
          emptyDesc="Add the drug to the formulary, then receive stock."
          emptyAction={<Button size="sm" onClick={() => setAdding(true)}><Plus className="mr-1.5 h-4 w-4" /> Add drug</Button>}
          toolbar={<Button size="sm" className="ml-auto" onClick={() => setAdding(true)}><Plus className="mr-1.5 h-4 w-4" /> Add drug</Button>}
        />

      {action && <MovementDialog key={`${action.drug.id}-${action.kind}`} action={action} onClose={() => setAction(null)} onDone={() => { setAction(null); load(); }} />}
      {priceFor && <PriceDialog key={priceFor.id} drug={priceFor} onClose={() => setPriceFor(null)} onDone={() => { setPriceFor(null); load(); }} />}
      {adding && <AddDrugDialog onClose={() => setAdding(false)} onDone={() => { setAdding(false); load(); }} />}

      <Dialog open={!!history} onOpenChange={(v) => !v && setHistory(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{history?.drug.name} — stock history</DialogTitle></DialogHeader>
          <ul className="max-h-80 space-y-1.5 overflow-y-auto text-sm">
            {history?.rows.length === 0 && <li className="text-muted-foreground">No movements yet.</li>}
            {history?.rows.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 rounded-md border p-2">
                <span><b className={m.qty > 0 ? "text-emerald-700 dark:text-emerald-300" : "text-destructive"}>{m.qty > 0 ? "+" : ""}{m.qty}</b> <span className="capitalize">{m.kind}</span>{m.batch_no ? ` · batch ${m.batch_no}` : ""}{m.expiry_date ? ` · exp ${m.expiry_date}` : ""}{m.note ? ` · ${m.note}` : ""}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{new Date(m.created_at).toLocaleDateString("en-GB")} {m.user_name ? `· ${m.user_name.split(" ")[0]}` : ""}</span>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function MovementDialog({ action, onClose, onDone }: { action: NonNullable<Action>; onClose: () => void; onDone: () => void }) {
  const receive = action.kind === "receive";
  const [qty, setQty] = useState("");
  const [batch, setBatch] = useState("");
  const [expiry, setExpiry] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await api("/api/pharmacy/stock", { method: "POST", body: { drug_id: action.drug.id, kind: action.kind, qty: Number(qty), batch_no: batch, expiry_date: expiry, note } });
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    toast.success(receive ? "Stock received" : "Stock adjusted");
    onDone();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{receive ? "Receive stock" : "Adjust stock"} — {action.drug.name}</DialogTitle></DialogHeader>
        <form onSubmit={save} className="space-y-3">
          <p className="text-xs text-muted-foreground">On hand now: {action.drug.stock}{receive ? "" : ". Use a negative number to remove (damaged, expired, stock-take)."}</p>
          <div className="space-y-1.5"><Label htmlFor="qty">Quantity</Label><Input id="qty" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} placeholder={receive ? "e.g. 500" : "e.g. -12"} required /></div>
          {receive && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label htmlFor="batch">Batch no.</Label><Input id="batch" value={batch} onChange={(e) => setBatch(e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="exp">Expiry date</Label><Input id="exp" type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></div>
            </div>
          )}
          <div className="space-y-1.5"><Label htmlFor="note">{receive ? "Supplier / note (optional)" : "Reason (required)"}</Label><Input id="note" value={note} onChange={(e) => setNote(e.target.value)} required={!receive} /></div>
          <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AddDrugDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState("");
  const [form, setForm] = useState("tablet");
  const [reorder, setReorder] = useState("20");
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await api("/api/pharmacy/drugs", { method: "POST", body: { name, form, reorder_level: Number(reorder) } });
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    toast.success("Drug added");
    onDone();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Add drug to formulary</DialogTitle></DialogHeader>
        <form onSubmit={save} className="space-y-3">
          <div className="space-y-1.5"><Label htmlFor="dn">Name and strength</Label><Input id="dn" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Paracetamol 500 mg tablet" required /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="df">Form</Label>
              <select id="df" value={form} onChange={(e) => setForm(e.target.value)} className="h-10 w-full rounded-md border bg-background px-2 text-sm">{DRUG_FORMS.map((f) => <option key={f}>{f}</option>)}</select>
            </div>
            <div className="space-y-1.5"><Label htmlFor="dr">Re-order level</Label><Input id="dr" inputMode="numeric" value={reorder} onChange={(e) => setReorder(e.target.value)} /></div>
          </div>
          <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Add</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PriceDialog({ drug, onClose, onDone }: { drug: Drug; onClose: () => void; onDone: () => void }) {
  const [price, setPrice] = useState(String(drug.unit_price || ""));
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await api(`/api/pharmacy/drugs/${drug.id}`, { method: "PATCH", body: { unit_price: Number(price || 0) } });
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    toast.success("Price saved");
    onDone();
  }
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Unit price — {drug.name}</DialogTitle></DialogHeader>
        <form onSubmit={save} className="space-y-3">
          <p className="text-xs text-muted-foreground">Naira per unit (tablet, vial, bottle…). Dispensed quantities are added to the patient&apos;s invoice at this price. Leave 0 to not charge.</p>
          <Input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0" aria-label="Unit price" />
          <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
