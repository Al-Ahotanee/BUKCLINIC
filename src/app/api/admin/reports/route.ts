import { requireRole, json, fail } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { buildReport, buildRevenue, parseRange, revenueCsv, toCsv, visitListCsv } from "@/lib/reports";

export const dynamic = "force-dynamic";

// Admin: clinic statistics for a date range. ?from=YYYY-MM-DD&to=YYYY-MM-DD
// ?report=revenue returns payments collected by day and method instead of visit statistics.
// ?format=csv&report=visits|per_day|diagnoses|workload|revenue downloads a spreadsheet instead.
export async function GET(req: Request) {
  const { user, error } = await requireRole("admin");
  if (error) return error;
  const params = new URL(req.url).searchParams;
  const range = parseRange(params);
  if (range.error) return fail(range.error);
  const { from, to } = range;
  const which = params.get("report") || "activity";

  if (params.get("format") === "csv") {
    let body: string;
    if (which === "visits") body = await visitListCsv(from, to);
    else if (which === "revenue") body = await revenueCsv(from, to);
    else {
      const r = await buildReport(from, to);
      if (which === "per_day") body = toCsv(["Date", "Visits"], r.per_day.map((d) => [d.date, d.visits]));
      else if (which === "diagnoses") body = toCsv(["ICD-10", "Diagnosis", "Cases"], r.top_diagnoses.map((d) => [d.code, d.description, d.n]));
      else if (which === "workload") body = toCsv(["Doctor", "Visits", "Completed"], r.doctor_workload.map((d) => [d.doctor, d.visits, d.completed]));
      else return fail("Unknown report");
    }
    await audit(user!, "report_export", "report", which, `${from}..${to}`);
    return new Response("﻿" + body, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="buk-clinic-${which}-${from}-to-${to}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (which === "revenue") return json(await buildRevenue(from, to));
  return json(await buildReport(from, to));
}
