"use client";

import { useEffect, useState } from "react";
import { CalendarDays, ClipboardList, FlaskConical, Pill, Sparkles, Stethoscope, Users } from "lucide-react";
import { api, type SessionUser } from "@/lib/api";
import { PORTAL_LABEL } from "@/lib/roles";
import { StatCard } from "./stat-card";
import { PatientsPanel } from "@/components/patients/patients-panel";

export type StaffRoleKey = "records" | "nurse" | "lab" | "pharmacist";
export type StaffSection = "overview" | "patients";

export const STAFF_SECTIONS: Record<StaffRoleKey, Array<{ key: StaffSection; label: string; icon: React.ComponentType<{ className?: string }> }>> = {
  records: [
    { key: "overview", label: "Overview", icon: Sparkles },
    { key: "patients", label: "Patients", icon: Users },
  ],
  nurse: [
    { key: "overview", label: "Overview", icon: Sparkles },
    { key: "patients", label: "Patients", icon: Users },
  ],
  lab: [{ key: "overview", label: "Overview", icon: Sparkles }],
  pharmacist: [{ key: "overview", label: "Overview", icon: Sparkles }],
};

// Modules planned for each role (see docs/TODO.md). Marked as they are delivered.
const MODULES: Record<StaffRoleKey, Array<{ icon: React.ComponentType<{ className?: string }>; title: string; desc: string }>> = {
  records: [
    { icon: ClipboardList, title: "Check-in and queue", desc: "Open a visit and manage today's waiting list." },
  ],
  nurse: [
    { icon: ClipboardList, title: "Triage", desc: "Record vital signs and set the visit priority." },
    { icon: Stethoscope, title: "Immunisation records", desc: "Record vaccines given and the next dose due." },
  ],
  lab: [{ icon: FlaskConical, title: "Lab worklist", desc: "Receive test requests, collect samples and enter results." }],
  pharmacist: [{ icon: Pill, title: "Dispensing", desc: "See prescriptions sent by doctors and mark them as dispensed." }],
};

export function StaffDash({ user, section }: { user: SessionUser; section: StaffSection; setSection: (s: StaffSection) => void }) {
  const role = user.role as StaffRoleKey;
  const [s, setS] = useState<{ patients: number; visits_today: number; waiting: number; appointments_today: number } | null>(null);
  useEffect(() => {
    api<{ patients: number; visits_today: number; waiting: number; appointments_today: number }>("/api/clinic/summary").then((r) => r.ok && setS(r.data));
  }, []);

  if (section === "patients") {
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          {role === "records" ? "Register patients and keep their biodata up to date." : "Look up a patient and update clinical information such as allergies and blood group."}
        </p>
        <PatientsPanel role={user.role} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Welcome, {user.name.split(" ")[0]}</h2>
        <p className="text-sm text-muted-foreground">{PORTAL_LABEL[role]} · Bayero University Clinic</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={Users} label="Registered patients" value={s?.patients ?? 0} loading={!s} />
        <StatCard icon={ClipboardList} label="Visits today" value={s?.visits_today ?? 0} loading={!s} />
        <StatCard icon={Stethoscope} label="Waiting now" value={s?.waiting ?? 0} loading={!s} tone="amber" />
        <StatCard icon={CalendarDays} label="Appointments today" value={s?.appointments_today ?? 0} loading={!s} />
      </div>
      <div className="rounded-xl border bg-card p-5">
        <h3 className="font-semibold">Coming next for your role</h3>
        <p className="mb-4 text-sm text-muted-foreground">Being added in stages. Each one appears in the menu as soon as it is ready.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {MODULES[role].map((m) => (
            <div key={m.title} className="flex gap-3 rounded-lg border p-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10"><m.icon className="h-4 w-4 text-primary" /></span>
              <div>
                <p className="text-sm font-semibold">{m.title}</p>
                <p className="text-xs text-muted-foreground">{m.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
