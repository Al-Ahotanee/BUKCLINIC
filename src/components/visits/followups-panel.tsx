"use client";

import { useEffect, useState } from "react";
import { Phone } from "lucide-react";
import { api, formatDatePlain } from "@/lib/api";
import type { FollowUp } from "@/lib/nursing-types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable } from "@/components/ui/data-table";

/** Patients the doctor asked to return, with overdue ones first-class so staff can call them. */
export function FollowUpsPanel() {
  const [days, setDays] = useState(14);
  const [rows, setRows] = useState<FollowUp[] | null>(null);
  useEffect(() => {
    let live = true;
    api<{ followups: FollowUp[] }>(`/api/followups?days=${days}`).then((r) => live && r.ok && setRows(r.data.followups));
    return () => { live = false; };
  }, [days]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {[7, 14, 30].map((d) => <Button key={d} size="sm" variant={days === d ? "default" : "outline"} onClick={() => { setRows(null); setDays(d); }}>Next {d} days</Button>)}
        <span className="ml-auto text-xs text-muted-foreground">Overdue follow-ups from the last 30 days are included.</span>
      </div>
      {rows === null ? (
        <Skeleton className="h-40 rounded-xl" />
      ) : (
        <DataTable<FollowUp>
          label="Follow-ups due"
          columns={[
            {
              key: "patient",
              header: "Patient",
              width: "26%",
              sortValue: (f) => f.patient_name.toLowerCase(),
              render: (f) => (
                <span className="min-w-0">
                  <span className="block truncate font-medium">{f.patient_name}</span>
                  <span className="block font-mono text-xs text-muted-foreground">{f.patient_no}</span>
                </span>
              ),
            },
            { key: "diagnosis", header: "Diagnosis", render: (f) => <span className="truncate text-muted-foreground">{f.diagnosis ?? "No diagnosis recorded"}</span> },
            { key: "doctor", header: "Doctor", render: (f) => <span className="text-muted-foreground">{f.doctor_name ?? "—"}</span> },
            { key: "phone", header: "Phone", render: (f) => (f.phone ? <a href={`tel:${f.phone}`} className="inline-flex items-center gap-1 text-xs text-primary"><Phone className="h-3.5 w-3.5" />{f.phone}</a> : <span className="text-muted-foreground">—</span>) },
            { key: "due", header: "Due", align: "right", nowrap: true, sortValue: (f) => f.follow_up_date, render: (f) => <span className="text-xs">{formatDatePlain(f.follow_up_date)}</span> },
            {
              key: "status",
              header: "Status",
              align: "center",
              sortValue: (f) => f.days_from_today,
              render: (f) => (f.days_from_today < 0 ? <Badge variant="destructive">{-f.days_from_today} d overdue</Badge> : f.days_from_today === 0 ? <Badge className="bg-amber-500 text-white hover:bg-amber-500">Today</Badge> : <Badge variant="secondary">in {f.days_from_today} d</Badge>),
            },
          ]}
          rows={rows}
          getRowKey={(f) => f.visit_id}
          defaultPageSize={10}
          minWidth="760px"
          emptyTitle="No follow-ups due"
          emptyDesc="Patients appear here when a doctor sets a follow-up date and they have not come back yet."
        />
      )}
    </div>
  );
}
