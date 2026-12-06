import { BRAND } from "@/lib/brand";
import { BrandImage } from "@/components/site/brand-image";
import { CrestFallback } from "@/components/site/logo";

/** BUK Clinic letterhead used by printable documents (certificate, referral). Always light so it prints cleanly. */
export function Letterhead({ title, numberLabel, number }: { title: string; numberLabel: string; number: string }) {
  return (
    <header className="flex items-start justify-between gap-4 border-b-4 border-[#0E8FAE] pb-4">
      <div className="flex items-center gap-3">
        <BrandImage
          sources={[BRAND.logoLocal, BRAND.logoRemote]}
          alt="Bayero University Kano crest"
          className="h-16 w-16 object-contain"
          fallback={<CrestFallback className="h-16 w-14" />}
        />
        <div className="leading-tight">
          <p className="text-lg font-extrabold uppercase tracking-wide text-[#0A5C73]">Bayero University, Kano</p>
          <p className="text-sm font-semibold text-slate-700">University Clinic</p>
          <p className="text-[11px] text-slate-500">{BRAND.motto}</p>
        </div>
      </div>
      <div className="text-right">
        <p className="text-lg font-extrabold uppercase tracking-wider text-[#0E8FAE]">{title}</p>
        <p className="mt-1 text-xs text-slate-500">{numberLabel}</p>
        <p className="font-mono text-sm font-bold">{number}</p>
      </div>
    </header>
  );
}

export function SignatureBlock({ name, specialization, note }: { name: string; specialization: string | null; note: string }) {
  return (
    <footer className="mt-12 flex flex-wrap items-end justify-between gap-6 border-t border-slate-300 pt-4">
      <p className="max-w-[320px] text-[11px] leading-snug text-slate-500">{note}</p>
      <div className="min-w-[200px] text-center">
        <p className="font-[cursive] text-xl italic text-[#0A5C73]">{name}</p>
        <div className="mt-1 border-t border-slate-700 pt-1">
          <p className="text-sm font-semibold">{name}</p>
          <p className="text-[11px] text-slate-500">{specialization || "Medical Officer"} · BUK Clinic</p>
        </div>
      </div>
    </footer>
  );
}
