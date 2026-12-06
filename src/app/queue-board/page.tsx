"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Stethoscope } from "lucide-react";
import { api } from "@/lib/api";
import { BRAND } from "@/lib/brand";
import { useClinicSettings } from "@/lib/clinic-settings-client";

type Board = {
  date: string;
  updated: string;
  serving: number[];
  at_lab: number;
  at_pharmacy: number;
  waiting: Array<{ queue_no: number | null; priority: string; arrived: string }>;
  completed: number;
};

/** Public waiting-room display: /queue-board. Big text, no login, refreshes every 10 s. */
export default function QueueBoardPage() {
  const [data, setData] = useState<Board | null>(null);
  const [clock, setClock] = useState("");
  const clinic = useClinicSettings();

  useEffect(() => {
    const tick = () => setClock(new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit" }).format(new Date()));
    tick();
    const c = setInterval(tick, 1000 * 30);
    const load = () => api<Board>("/api/queue-board").then((r) => r.ok && setData(r.data));
    load();
    const t = setInterval(load, 1000 * 10);
    return () => {
      clearInterval(t);
      clearInterval(c);
    };
  }, []);

  return (
    <main className="flex min-h-screen flex-col bg-[#06232B] text-white">
      <header className="flex items-center justify-between gap-4 border-b-4 border-[#0E8FAE] px-8 py-5">
        <div className="flex items-center gap-4">
          <img src={BRAND.logoLocal} alt="" className="h-14 w-14 rounded-full bg-white p-1 object-contain" />
          <div>
            <h1 className="text-2xl font-extrabold uppercase tracking-wide">{clinic.name}</h1>
            <p className="text-sm text-white/70">{clinic.clinic_name} · consultation queue · {data ? new Date(data.date + "T00:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }) : "…"}</p>
          </div>
        </div>
        <p className="text-4xl font-bold tabular-nums text-[#7BC5D4]">{clock}</p>
      </header>

      <section className="grid flex-1 content-start gap-6 px-8 py-8 lg:grid-cols-[2fr_3fr]">
        <div className="flex flex-col items-center justify-center rounded-3xl border-4 border-[#0E8FAE] bg-[#0A3B47] p-8">
          <p className="text-lg font-semibold uppercase tracking-[0.3em] text-[#7BC5D4]">Now being attended</p>
          {data ? (
            data.serving.length ? (
              <div className="mt-4 flex flex-wrap justify-center gap-6">
                {data.serving.map((n) => (
                  <span key={n} className="text-[10rem] font-extrabold leading-none text-white">{n}</span>
                ))}
              </div>
            ) : (
              <p className="mt-6 text-4xl font-bold text-white/60">—</p>
            )
          ) : (
            <p className="mt-6 animate-pulse text-4xl font-bold text-white/40">…</p>
          )}
          <p className="mt-6 text-center text-white/70">
            {data ? `${data.at_lab} at the laboratory · ${data.at_pharmacy} at the pharmacy · ${data.completed} seen today` : ""}
          </p>
        </div>

        <div className="rounded-3xl border border-white/15 bg-[#0A3B47]/60 p-8">
          <p className="text-lg font-semibold uppercase tracking-[0.3em] text-[#7BC5D4]">Waiting</p>
          {data && data.waiting.length === 0 && <p className="mt-8 text-3xl font-bold text-white/50">Queue is empty</p>}
          <ol className="mt-4 grid grid-cols-2 content-start gap-4 sm:grid-cols-3">
            {data?.waiting.map((w) => (
              <li key={w.queue_no ?? w.arrived} className={"flex flex-col items-center rounded-2xl p-4 " + (w.priority === "emergency" ? "bg-red-600" : w.priority === "urgent" ? "bg-amber-500 text-[#06232B]" : "bg-white/10")}>
                <span className="text-6xl font-extrabold leading-none tabular-nums">{w.queue_no ?? "–"}</span>
                <span className="mt-1 text-sm text-white/80">arrived {w.arrived}</span>
              </li>
            ))}
          </ol>
          {data && data.waiting.length > 0 && <p className="mt-4 text-sm text-white/60">{data.waiting.length} patient{data.waiting.length === 1 ? "" : "s"} waiting · numbers are called in order, emergencies first</p>}
        </div>
      </section>

      <footer className="flex items-center justify-between border-t border-white/15 px-8 py-4 text-sm text-white/60">
        <p className="flex items-center gap-2"><Stethoscope className="h-4 w-4" /> In an emergency, go straight to the nursing station. {clinic.working_hours}</p>
        <p className="flex items-center gap-3">
          <span>updated {data?.updated ?? "…"}</span>
          <Link href="/" className="underline decoration-white/40 hover:decoration-white">Clinic portal</Link>
        </p>
      </footer>
    </main>
  );
}
