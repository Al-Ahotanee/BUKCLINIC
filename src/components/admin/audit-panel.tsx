"use client";

import { useEffect, useState } from "react";
import { Download, Loader2, ScrollText, Search } from "lucide-react";
import { api } from "@/lib/api";
import type { AuditPage, AuditRow } from "@/lib/reports-types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/dashboard/stat-card";

function when(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(d);
}

/** Read-only trail of who did what to which record (logins aside, clinical actions are logged by the API routes). */
export function AuditPanel() {
  const [q, setQ] = useState("");
  const [action, setAction] = useState("all");
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [actions, setActions] = useState<string[]>([]);
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");

  const base = `/api/admin/audit?q=${encodeURIComponent(q.trim())}&action=${action === "all" ? "" : encodeURIComponent(action)}`;
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      api<AuditPage>(base).then((r) => {
        if (!live) return;
        if (r.ok) { setRows(r.data.rows); setNext(r.data.next_before); setActions(r.data.actions); setError(""); }
        else setError(r.error);
      });
    }, q ? 250 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [base, q]);

  async function loadMore() {
    if (next == null) return;
    setMore(true);
    const r = await api<AuditPage>(`${base}&before=${next}`);
    setMore(false);
    if (r.ok) { setRows((cur) => [...(cur ?? []), ...r.data.rows]); setNext(r.data.next_before); }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search person, action, record…" className="h-10 pl-9" aria-label="Search the audit log" />
        </div>
        <Select value={action} onValueChange={setAction}>
          <SelectTrigger className="h-10 w-[200px]" aria-label="Filter by action"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All actions</SelectItem>
            {actions.map((a) => <SelectItem key={a} value={a}>{a.replace(/_/g, " ")}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button asChild variant="outline" size="sm" className="ml-auto"><a href={`${base}&format=csv`} download><Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV</a></Button>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
      {rows === null && !error ? (
        <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
      ) : rows && rows.length === 0 ? (
        <EmptyState icon={ScrollText} title="No matching entries" desc="Actions such as registering patients, viewing charts and issuing prescriptions are logged here." />
      ) : (
        rows && (
          <>
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="bg-muted/50 text-xs uppercase text-muted-foreground"><tr><th className="p-2.5">When</th><th className="p-2.5">Who</th><th className="p-2.5">Action</th><th className="p-2.5">Record</th><th className="p-2.5">Detail</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-t align-top">
                      <td className="whitespace-nowrap p-2.5 text-xs text-muted-foreground">{when(r.created_at)}</td>
                      <td className="p-2.5">{r.user_name ?? "—"}{r.role && <Badge variant="secondary" className="ml-1.5 rounded-full text-[10px] capitalize">{r.role}</Badge>}</td>
                      <td className="p-2.5 font-medium">{r.action.replace(/_/g, " ")}</td>
                      <td className="p-2.5 text-muted-foreground">{r.entity}{r.entity_id ? ` #${r.entity_id}` : ""}</td>
                      <td className="max-w-[260px] p-2.5 text-xs text-muted-foreground">{r.detail ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {next != null && (
              <div className="flex justify-center"><Button variant="outline" onClick={loadMore} disabled={more}>{more && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Load older entries</Button></div>
            )}
          </>
        )
      )}
    </div>
  );
}
