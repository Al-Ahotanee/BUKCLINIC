"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { faFileCsv } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { api } from "@/lib/api";
import type { AuditRow } from "@/lib/reports-types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, type Column } from "@/components/ui/data-table";

const PAGE_SIZE = 25;

function when(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(d);
}

/** Read-only trail of who did what to which record (logins aside, clinical actions are logged by the API routes).
 *  Formal, paginated table — the audit log grows without bound, so pages come from the server. */
export function AuditPanel() {
  const [q, setQ] = useState("");
  const [action, setAction] = useState("all");
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [actions, setActions] = useState<string[]>([]);
  const [error, setError] = useState("");
  const seq = useRef(0);

  const load = useCallback(() => {
    const my = ++seq.current;
    const base = `/api/admin/audit?q=${encodeURIComponent(q.trim())}&action=${action === "all" ? "" : encodeURIComponent(action)}&limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`;
    api<{ rows: AuditRow[]; total: number; actions: string[] }>(base).then((r) => {
      if (my !== seq.current) return;
      if (r.ok) { setRows(r.data.rows); setTotal(r.data.total); setActions(r.data.actions); setError(""); }
      else { setError(r.error); setRows([]); setTotal(0); }
    });
  }, [q, action, page]);

  useEffect(() => {
    const t = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  const csv = `/api/admin/audit?format=csv&q=${encodeURIComponent(q.trim())}&action=${action === "all" ? "" : encodeURIComponent(action)}`;

  const columns: Column<AuditRow>[] = [
    { key: "created_at", header: "When", nowrap: true, width: "120px", render: (r) => <span className="text-xs tabular-nums text-muted-foreground">{when(r.created_at)}</span> },
    {
      key: "user_name",
      header: "Who",
      width: "22%",
      sortValue: (r) => r.user_name ?? "",
      render: (r) => (
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="font-medium">{r.user_name ?? "—"}</span>
          {r.role && <Badge variant="secondary" className="rounded-full text-[10px] capitalize">{r.role}</Badge>}
        </span>
      ),
    },
    { key: "action", header: "Action", nowrap: true, sortValue: (r) => r.action, render: (r) => <span className="font-medium capitalize">{r.action.replace(/_/g, " ")}</span> },
    { key: "entity", header: "Record", render: (r) => <span className="text-muted-foreground">{r.entity}{r.entity_id ? ` #${r.entity_id}` : ""}</span> },
    { key: "detail", header: "Detail", render: (r) => <span className="block max-w-[420px] truncate text-xs text-muted-foreground" title={r.detail ?? ""}>{r.detail ?? ""}</span> },
  ];

  return (
    <div className="space-y-4">
      <DataTable<AuditRow>
        label="Audit log"
        columns={columns}
        rows={rows}
        getRowKey={(r) => r.id}
        loading={rows === null}
        minWidth="760px"
        emptyTitle="No matching entries"
        emptyDesc="Actions such as registering patients, viewing charts and issuing prescriptions are logged here."
        search={{ value: q, onChange: (v) => { setQ(v); setPage(0); }, placeholder: "Search person, action, record…", label: "Search the audit log" }}
        server={{ page, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)), total, onPageChange: setPage }}
        toolbar={
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Select value={action} onValueChange={(v) => { setAction(v); setPage(0); }}>
              <SelectTrigger className="h-10 w-[190px]" aria-label="Filter by action"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All actions</SelectItem>
                {actions.map((a) => <SelectItem key={a} value={a}>{a.replace(/_/g, " ")}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button asChild variant="outline" size="sm">
              <a href={csv} download>
                <FontAwesomeIcon icon={faFileCsv} className="mr-1.5 text-sm text-emerald-600" /> Export CSV
              </a>
            </Button>
          </div>
        }
      />
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
