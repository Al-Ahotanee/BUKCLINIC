"use client";

import { useCallback, useEffect, useState } from "react";
import { FlaskConical, Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { ageOf } from "@/lib/patients-types";
import { LAB_FLAGS, type LabWorkItem } from "@/lib/ancillary-types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { EmptyState } from "@/components/dashboard/stat-card";
import { cn } from "@/lib/utils";
import { LabReportDialog } from "./lab-report";

const FLAG_CLS = { normal: "text-emerald-600", high: "text-amber-600", low: "text-amber-600", critical: "text-destructive font-semibold" } as const;

/** Laboratory worklist: collect samples and enter results. */
export function LabWorklist() {
  const [view, setView] = useState<"pending" | "done">("pending");
  const [items, setItems] = useState<LabWorkItem[] | null>(null);
  const [entering, setEntering] = useState<LabWorkItem | null>(null);
  const [reportOf, setReportOf] = useState<number | null>(null);

  const load = useCallback(() => {
    api<{ requests: LabWorkItem[] }>(`/api/lab/requests?view=${view}`).then((r) => r.ok && setItems(r.data.requests));
  }, [view]);
  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  async function collect(l: LabWorkItem) {
    const r = await api(`/api/lab/requests/${l.id}`, { method: "PATCH", body: { action: "collect" } });
    if (!r.ok) return toast.error(r.error);
    toast.success("Sample marked as collected");
    load();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Button size="sm" variant={view === "pending" ? "default" : "outline"} onClick={() => { setItems(null); setView("pending"); }}>Pending</Button>
        <Button size="sm" variant={view === "done" ? "default" : "outline"} onClick={() => { setItems(null); setView("done"); }}>Completed today</Button>
        <span className="ml-auto text-xs text-muted-foreground">refreshes automatically</span>
      </div>
      {items === null ? (
        <div className="space-y-3">{[0, 1].map((i) => <Skeleton key={i} className="h-20 rounded-xl" />)}</div>
      ) : items.length === 0 ? (
        <EmptyState icon={FlaskConical} title={view === "pending" ? "No pending tests" : "No results entered today"} desc="Requests from doctors appear here as soon as they are sent." />
      ) : (
        <ul className="space-y-3">
          {items.map((l) => (
            <li key={l.id} className={cn("flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4", l.priority === "urgent" && l.status !== "completed" && "border-amber-500/50")}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10"><FlaskConical className="h-5 w-5 text-primary" /></span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{l.test_name} {l.priority === "urgent" && <Badge variant="outline" className="ml-1 border-amber-500/50 text-amber-700 dark:text-amber-300">Urgent</Badge>}</p>
                <p className="truncate text-xs text-muted-foreground">{l.patient_name} · {l.patient_no}{l.date_of_birth ? ` · ${ageOf(l.date_of_birth)}` : ""}{l.sex ? ` · ${l.sex}` : ""} · requested {l.requested_time}{l.requested_by_name ? ` by ${l.requested_by_name}` : ""}</p>
                {l.clinical_note && <p className="text-xs">Note: {l.clinical_note}</p>}
                {l.status === "completed" && (
                  <p className="mt-0.5 text-sm"><span className={l.flag ? FLAG_CLS[l.flag] : ""}>{l.result_value} {l.unit}</span>{l.flag ? ` (${l.flag})` : ""}{l.reference_range ? <span className="text-xs text-muted-foreground"> · ref {l.reference_range}</span> : null}{l.result_text ? <span className="block text-xs text-muted-foreground">{l.result_text}</span> : null}</p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="secondary" className="capitalize">{l.status}</Badge>
                {l.status === "requested" && <Button size="sm" variant="outline" onClick={() => collect(l)}>Collect sample</Button>}
                {(l.status === "requested" || l.status === "collected") && <Button size="sm" onClick={() => setEntering(l)}>Enter result</Button>}
                {l.status === "completed" && <Button size="sm" variant="outline" onClick={() => setReportOf(l.visit_id)}><Printer className="mr-1.5 h-3.5 w-3.5" /> Report</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Sheet open={!!entering} onOpenChange={(o) => !o && setEntering(null)}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
          {entering && <ResultForm key={entering.id} item={entering} onClose={() => setEntering(null)} onSaved={load} />}
        </SheetContent>
      </Sheet>
      <LabReportDialog visitId={reportOf} onOpenChange={(o) => !o && setReportOf(null)} />
    </div>
  );
}

function ResultForm({ item, onClose, onSaved }: { item: LabWorkItem; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ result_value: "", unit: "", reference_range: "", flag: "normal", result_text: "" });
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    const r = await api(`/api/lab/requests/${item.id}`, { method: "PATCH", body: { action: "result", ...f } });
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    toast.success("Result saved and sent to the doctor");
    onSaved();
    onClose();
  }
  return (
    <>
      <SheetHeader className="border-b p-4">
        <SheetTitle>{item.test_name}</SheetTitle>
        <SheetDescription>{item.patient_name} · {item.patient_no}</SheetDescription>
      </SheetHeader>
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><Label htmlFor="lr-v">Result</Label><Input id="lr-v" value={f.result_value} onChange={(e) => setF({ ...f, result_value: e.target.value })} placeholder="e.g. 11.2 or Positive" /></div>
          <div className="space-y-1.5"><Label htmlFor="lr-u">Unit</Label><Input id="lr-u" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} placeholder="g/dL" /></div>
          <div className="space-y-1.5"><Label htmlFor="lr-r">Reference range</Label><Input id="lr-r" value={f.reference_range} onChange={(e) => setF({ ...f, reference_range: e.target.value })} placeholder="12 – 16" /></div>
          <div className="space-y-1.5">
            <Label htmlFor="lr-f">Flag</Label>
            <select id="lr-f" value={f.flag} onChange={(e) => setF({ ...f, flag: e.target.value })} className="h-9 w-full rounded-md border bg-background px-3 text-sm capitalize">
              {LAB_FLAGS.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </div>
        </div>
        <div className="space-y-1.5"><Label htmlFor="lr-t">Comment / interpretation</Label><Textarea id="lr-t" rows={4} value={f.result_text} onChange={(e) => setF({ ...f, result_text: e.target.value })} /></div>
      </div>
      <SheetFooter className="border-t p-4">
        <Button className="w-full" onClick={save} disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save result</Button>
      </SheetFooter>
    </>
  );
}
