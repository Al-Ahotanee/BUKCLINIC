"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { DEFAULT_CLINIC_SETTINGS, type ClinicSettings } from "@/lib/clinic-settings";

// Module-level cache: settings are tiny and rarely change; every letterhead shares one fetch.
let cache: ClinicSettings | null = null;
let inflight: Promise<ClinicSettings> | null = null;

export async function fetchClinicSettings(): Promise<ClinicSettings> {
  if (cache) return cache;
  if (!inflight) {
    inflight = api<{ settings: Partial<ClinicSettings> }>("/api/clinic/settings").then((r) => {
      const s = r.ok ? { ...DEFAULT_CLINIC_SETTINGS, ...r.data.settings } : { ...DEFAULT_CLINIC_SETTINGS };
      cache = s;
      return s;
    });
  }
  return inflight;
}

/** Hook for printables: renders defaults immediately, swaps in the saved values once loaded. */
export function useClinicSettings(): ClinicSettings {
  const [s, setS] = useState<ClinicSettings>(cache ?? DEFAULT_CLINIC_SETTINGS);
  useEffect(() => {
    let live = true;
    // Resolves immediately from the module cache when another printable already fetched it.
    fetchClinicSettings().then((v) => live && setS(v));
    return () => {
      live = false;
    };
  }, []);
  return s;
}
