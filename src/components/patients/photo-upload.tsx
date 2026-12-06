"use client";

import { useRef, useState } from "react";
import { Camera, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api, initials } from "@/lib/api";
import type { Patient } from "@/lib/patients-types";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

/** Reads an image file, squares-crops nothing (keeps aspect), resizes to <=320px and returns a JPEG data URL. */
async function resizeToDataUrl(file: File, max = 320): Promise<string> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") throw new Error("Choose a JPEG, PNG or WebP image");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not process the image");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Patient avatar: photo when present, initials otherwise. With `canUpload` (records / admin),
 * a camera badge opens the file picker (resized and uploaded as a data URL); a trash badge removes the photo.
 */
export function PatientPhoto({
  patient,
  canUpload,
  onUpdated,
  className,
}: {
  patient: Patient;
  canUpload?: boolean;
  onUpdated?: (p: Patient) => void;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const name = `${patient.first_name} ${patient.last_name}`;

  async function upload(file: File) {
    setBusy(true);
    try {
      const photo = await resizeToDataUrl(file);
      const r = await api<{ patient: Patient }>(`/api/patients/${patient.id}/photo`, { method: "POST", body: { photo } });
      if (!r.ok) return toast.error(r.error);
      toast.success("Photo saved");
      onUpdated?.(r.data.patient);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not upload the photo");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    const r = await api<{ patient: Patient }>(`/api/patients/${patient.id}/photo`, { method: "DELETE" });
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    toast.success("Photo removed");
    onUpdated?.(r.data.patient);
  }

  return (
    <div className={"relative shrink-0 " + (className ?? "")}>
      <Avatar className="h-full w-full border">
        {patient.photo_url ? (
          <img src={patient.photo_url} alt={name} className="h-full w-full object-cover" />
        ) : (
          <AvatarFallback className="bg-primary/10 text-sm font-bold text-primary">{initials(name)}</AvatarFallback>
        )}
      </Avatar>
      {canUpload && !busy && (
        <>
          <button
            type="button"
            aria-label={patient.photo_url ? "Replace photo" : "Upload photo"}
            title={patient.photo_url ? "Replace photo" : "Upload photo"}
            onClick={() => input.current?.click()}
            className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm transition-transform hover:scale-110"
          >
            <Camera className="h-3 w-3" />
          </button>
          {patient.photo_url && (
            <button
              type="button"
              aria-label="Remove photo"
              title="Remove photo"
              onClick={remove}
              className="absolute -bottom-1 left-[-0.25rem] flex h-6 w-6 items-center justify-center rounded-full bg-destructive text-white shadow-sm transition-transform hover:scale-110"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </>
      )}
      {busy && (
        <span className="absolute inset-0 flex items-center justify-center rounded-full bg-background/70">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
        </span>
      )}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void upload(f);
        }}
      />
    </div>
  );
}
