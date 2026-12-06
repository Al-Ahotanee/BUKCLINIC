"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Loader2, Pill } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { PharmacyItem } from "@/lib/ancillary-types";
import type { Drug } from "@/lib/pharmacy-types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/dashboard/stat-card";

/** Pharmacy: prescriptions sent by doctors for clinic visits, ready to dispense. */
export function DispensingList() {
  const [view, setView] = useState<"pending" | "done">("pending");
  const [items, setItems] = useState<PharmacyItem[] | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [drugs, setDrugs] = useState<Drug[]>([]);
  // per prescription, per item: what left the shelf { name typed/picked, qty }
  const [lines, setLines] = useState<Record<string, { name: string; qty: string }>>({});
  useEffect(() => {
    api<{ drugs: Drug[] }>("/api/pharmacy/drugs").then((r) => r.ok && setDrugs(r.data.drugs));
  }, []);
  const lineOf = (p: PharmacyItem, k: number) => {
    const set = lines[`${p.id}-${k}`];
    if (set) return set;
    // first guess: a formulary drug whose name starts with the prescribed drug name
    const typed = p.items[k].drug.trim().toLowerCase();
    const guess = typed ? drugs.find((x) => x.name.toLowerCase().startsWith(typed)) : undefined;
    return { name: guess?.name ?? "", qty: "" };
  };

  const load = useCallback(() => {
    api<{ prescriptions: PharmacyItem[] }>(`/api/pharmacy/prescriptions?view=${view}`).then((r) => r.ok && setItems(r.data.prescriptions));
  }, [view]);
  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  async function dispense(p: PharmacyItem) {
    setBusy(p.id);
    const stockLines = p.items
      .map((_, k) => {
        const l = lineOf(p, k);
        const drug = drugs.find((x) => x.name === l.name);
        return drug && Number(l.qty) > 0 ? { drug_id: drug.id, qty: Number(l.qty) } : null;
      })
      .filter(Boolean);
    const r = await api(`/api/pharmacy/prescriptions/${p.id}`, { method: "PATCH", body: { action: "dispense", note: notes[p.id], lines: stockLines } });
    setBusy(null);
    if (!r.ok) return toast.error(r.error);
    toast.success(`${p.rx_no} dispensed`);
    load();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Button size="sm" variant={view === "pending" ? "default" : "outline"} onClick={() => { setItems(null); setView("pending"); }}>To dispense</Button>
        <Button size="sm" variant={view === "done" ? "default" : "outline"} onClick={() => { setItems(null); setView("done"); }}>Dispensed today</Button>
        <span className="ml-auto text-xs text-muted-foreground">refreshes automatically</span>
      </div>
      <datalist id="formulary">{drugs.map((x) => <option key={x.id} value={x.name}>{x.stock} in stock</option>)}</datalist>
      {items === null ? (
        <div className="space-y-3">{[0, 1].map((i) => <Skeleton key={i} className="h-28 rounded-xl" />)}</div>
      ) : items.length === 0 ? (
        <EmptyState icon={Pill} title={view === "pending" ? "Nothing to dispense" : "Nothing dispensed yet today"} desc="Prescriptions appear here after the doctor sends them." />
      ) : (
        <ul className="space-y-3">
          {items.map((p) => (
            <li key={p.id} className="rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold">{p.patient_name} <span className="text-xs font-normal text-muted-foreground">{p.patient_no}</span></p>
                  <p className="text-xs text-muted-foreground">{p.rx_no} · {p.doctor_name ?? "Doctor"} · sent {p.sent_time}{p.diagnosis ? ` · ${p.diagnosis}` : ""}</p>
                </div>
                {p.allergies && <p className="flex items-center gap-1 rounded-md bg-destructive/10 px-2 py-1 text-xs font-semibold text-destructive"><AlertTriangle className="h-3.5 w-3.5" /> Allergies: {p.allergies}</p>}
              </div>
              <table className="mt-3 w-full text-sm">
                <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="py-1 font-medium">Medicine</th><th className="font-medium">Dose</th><th className="font-medium">Frequency</th><th className="font-medium">Duration</th>{view === "pending" && <th className="font-medium">Stock item · qty given</th>}</tr></thead>
                <tbody>
                  {p.items.map((i, k) => (
                    <tr key={k} className="border-b last:border-0 align-top">
                      <td className="py-1.5 font-medium">{i.drug}{i.instructions && <span className="block text-xs font-normal text-muted-foreground">{i.instructions}</span>}</td>
                      <td>{i.dosage}</td><td>{i.frequency}</td><td>{i.duration}</td>
                      {view === "pending" && (
                        <td className="py-1">
                          <div className="flex gap-1.5">
                            <Input list="formulary" className="h-8 min-w-40" placeholder="Formulary drug" value={lineOf(p, k).name} onChange={(e) => setLines({ ...lines, [`${p.id}-${k}`]: { ...lineOf(p, k), name: e.target.value } })} />
                            <Input className="h-8 w-16" inputMode="numeric" placeholder="Qty" value={lineOf(p, k).qty} onChange={(e) => setLines({ ...lines, [`${p.id}-${k}`]: { ...lineOf(p, k), qty: e.target.value } })} />
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              {p.instructions && <p className="mt-2 text-xs text-muted-foreground">Instructions: {p.instructions}</p>}
              {view === "pending" ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Input className="min-w-48 flex-1" placeholder="Pharmacist note (e.g. substitution, counselling given)" value={notes[p.id] ?? ""} onChange={(e) => setNotes({ ...notes, [p.id]: e.target.value })} />
                  <Button onClick={() => dispense(p)} disabled={busy === p.id}>{busy === p.id && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Mark as dispensed</Button>
                </div>
              ) : (
                p.dispense_note && <p className="mt-2 text-xs">Note: {p.dispense_note}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
