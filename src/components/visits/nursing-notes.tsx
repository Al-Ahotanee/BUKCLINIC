"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { NOTE_TYPES, NOTE_TYPE_LABEL, type NoteType, type NursingNote } from "@/lib/nursing-types";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";

const when = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

/** Append-only nursing notes for a visit. canAdd = nurse/admin; doctors get the read-only list. */
export function NursingNotes({ visitId, canAdd }: { visitId: number; canAdd: boolean }) {
  const [notes, setNotes] = useState<NursingNote[] | null>(null);
  const [type, setType] = useState<NoteType>("observation");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api<{ notes: NursingNote[] }>(`/api/visits/${visitId}/nursing`).then((r) => r.ok && setNotes(r.data.notes));
  }, [visitId]);
  useEffect(() => {
    load();
  }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await api(`/api/visits/${visitId}/nursing`, { method: "POST", body: { note_type: type, note: text } });
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    setText("");
    load();
  }

  return (
    <div className="space-y-3">
      {notes === null ? (
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
      ) : notes.length === 0 ? (
        <p className="text-sm text-muted-foreground">No nursing notes for this visit yet.</p>
      ) : (
        <ul className="space-y-2">
          {notes.map((n) => (
            <li key={n.id} className="rounded-lg border p-3 text-sm">
              <p className="text-xs font-semibold text-primary">{NOTE_TYPE_LABEL[n.note_type]} <span className="font-normal text-muted-foreground">· {when(n.created_at)}{n.nurse_name ? ` · ${n.nurse_name}` : ""}</span></p>
              <p className="mt-1 whitespace-pre-wrap">{n.note}</p>
            </li>
          ))}
        </ul>
      )}
      {canAdd && (
        <form onSubmit={add} className="space-y-2 rounded-lg border bg-muted/30 p-3">
          <select value={type} onChange={(e) => setType(e.target.value as NoteType)} className="h-9 w-full rounded-md border bg-background px-2 text-sm" aria-label="Note type">
            {NOTE_TYPES.map((t) => <option key={t} value={t}>{NOTE_TYPE_LABEL[t]}</option>)}
          </select>
          <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Injection diclofenac 75 mg IM given, right gluteal; no reaction after 15 min." rows={3} required />
          <Button type="submit" size="sm" disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Add note</Button>
          <p className="text-xs text-muted-foreground">Notes cannot be edited or deleted once saved.</p>
        </form>
      )}
    </div>
  );
}

export function NursingSheet({ visit, onOpenChange, canAdd }: { visit: { id: number; patient_name: string } | null; onOpenChange: (o: boolean) => void; canAdd: boolean }) {
  return (
    <Sheet open={!!visit} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader><SheetTitle>Nursing notes</SheetTitle><SheetDescription>{visit?.patient_name}</SheetDescription></SheetHeader>
        <div className="p-4">{visit && <NursingNotes key={visit.id} visitId={visit.id} canAdd={canAdd} />}</div>
      </SheetContent>
    </Sheet>
  );
}
