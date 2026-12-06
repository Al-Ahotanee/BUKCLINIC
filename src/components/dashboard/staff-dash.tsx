"use client";

import { useEffect, useState } from "react";
import { CalendarClock, CalendarDays, ClipboardList, FlaskConical, Package, Pill, Receipt, Sparkles, Stethoscope, Users } from "lucide-react";
import { api, type SessionUser } from "@/lib/api";
import { PORTAL_LABEL } from "@/lib/roles";
import { StatCard } from "./stat-card";
import { PatientsPanel } from "@/components/patients/patients-panel";
import { QueuePanel } from "@/components/visits/queue-panel";
import { LabWorklist } from "@/components/lab/lab-worklist";
import { DispensingList } from "@/components/pharmacy/dispensing-list";
import { StockPanel } from "@/components/pharmacy/stock-panel";
import { BillingPanel } from "@/components/billing/billing-panel";
import { FollowUpsPanel } from "@/components/visits/followups-panel";

export type StaffRoleKey = "records" | "nurse" | "lab" | "pharmacist";
export type StaffSection = "overview" | "patients" | "queue" | "lab" | "pharmacy" | "stock" | "followups" | "billing";

export const STAFF_SECTIONS: Record<StaffRoleKey, Array<{ key: StaffSection; label: string; icon: React.ComponentType<{ className?: string }> }>> = {
  records: [
    { key: "overview", label: "Overview", icon: Sparkles },
    { key: "queue", label: "Check-in & queue", icon: ClipboardList },
    { key: "patients", label: "Patients", icon: Users },
    { key: "followups", label: "Follow-ups", icon: CalendarClock },
    { key: "billing", label: "Billing", icon: Receipt },
  ],
  nurse: [
    { key: "overview", label: "Overview", icon: Sparkles },
    { key: "queue", label: "Queue & triage", icon: ClipboardList },
    { key: "patients", label: "Patients", icon: Users },
    { key: "followups", label: "Follow-ups", icon: CalendarClock },
  ],
  lab: [
    { key: "overview", label: "Overview", icon: Sparkles },
    { key: "lab", label: "Lab worklist", icon: FlaskConical },
  ],
  pharmacist: [
    { key: "overview", label: "Overview", icon: Sparkles },
    { key: "pharmacy", label: "Dispensing", icon: Pill },
    { key: "stock", label: "Drug stock", icon: Package },
  ],
};

// Modules planned for each role (see docs/TODO.md). Marked as they are delivered.
const MODULES: Record<StaffRoleKey, Array<{ icon: React.ComponentType<{ className?: string }>; title: string; desc: string }>> = {
  records: [],
  nurse: [
    { icon: Stethoscope, title: "Immunisation records", desc: "Record vaccines given and the next dose due." },
  ],
  lab: [],
  pharmacist: [],
};

export function StaffDash({ user, section }: { user: SessionUser; section: StaffSection; setSection: (s: StaffSection) => void }) {
  const role = user.role as StaffRoleKey;
  const [s, setS] = useState<{ patients: number; visits_today: number; waiting: number; appointments_today: number } | null>(null);
  useEffect(() => {
    api<{ patients: number; visits_today: number; waiting: number; appointments_today: number }>("/api/clinic/summary").then((r) => r.ok && setS(r.data));
  }, []);

  if (section === "queue") return <QueuePanel role={user.role} />;
  if (section === "lab") return <LabWorklist />;
  if (section === "pharmacy") return <DispensingList />;
  if (section === "stock") return <StockPanel />;
  if (section === "followups") return <FollowUpsPanel />;
  if (section === "billing") return <BillingPanel isAdmin={false} />;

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
      {MODULES[role].length > 0 && (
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
      )}
    </div>
  );
}
