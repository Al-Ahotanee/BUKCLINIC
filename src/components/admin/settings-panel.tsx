"use client";

import { useEffect, useState } from "react";
import { Loader2, Save, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { DEFAULT_CLINIC_SETTINGS, SETTING_KEYS, SETTING_LABEL, SETTING_MAX, type ClinicSettings } from "@/lib/clinic-settings";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Admin: the clinic identity and contact details used on letterheads and printable documents. */
export function SettingsPanel() {
  const [form, setForm] = useState<ClinicSettings | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    api<{ settings: Partial<ClinicSettings> }>("/api/clinic/settings").then((r) => {
      if (live) setForm(r.ok ? { ...DEFAULT_CLINIC_SETTINGS, ...r.data.settings } : { ...DEFAULT_CLINIC_SETTINGS });
    });
    return () => {
      live = false;
    };
  }, []);

  async function save() {
    if (!form) return;
    setBusy(true);
    const r = await api<{ settings: Partial<ClinicSettings> }>("/api/clinic/settings", { method: "PUT", body: form });
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    setForm({ ...DEFAULT_CLINIC_SETTINGS, ...r.data.settings });
    toast.success("Clinic details saved — letterheads and printables will use them");
  }

  if (!form) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><Settings2 className="h-4 w-4 text-primary" /> Clinic details</CardTitle>
        <CardDescription>Printed on every letterhead: certificates, referrals, prescriptions, invoices, receipts, lab reports and the chart summary.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {SETTING_KEYS.map((k) => (
            <div key={k} className="space-y-1.5">
              <Label htmlFor={`set-${k}`}>{SETTING_LABEL[k]}</Label>
              <Input
                id={`set-${k}`}
                value={form[k]}
                onChange={(e) => setForm({ ...form, [k]: e.target.value })}
                placeholder={DEFAULT_CLINIC_SETTINGS[k]}
                maxLength={SETTING_MAX[k]}
              />
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          The seeded values are placeholders — set the real clinic address, phone and working hours before printing official documents.
          Working hours are shown to patients on the queue board footer.
        </p>
        <Button onClick={save} disabled={busy}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Save clinic details</Button>
      </CardContent>
    </Card>
  );
}
