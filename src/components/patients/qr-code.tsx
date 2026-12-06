"use client";

import qrcode from "qrcode-generator";

/** Small self-contained QR code rendered as inline SVG (crisp at any size, prints cleanly, no image request). */
export function QrCode({ text, className, title }: { text: string; className?: string; title?: string }) {
  const qr = qrcode(0, "M");
  qr.addData(text.slice(0, 200));
  qr.make();
  const n = qr.getModuleCount();
  let d = "";
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    }
  }
  return (
    <svg viewBox={`0 0 ${n} ${n}`} className={className} shapeRendering="crispEdges" role="img" aria-label={title ?? `QR code: ${text}`}>
      <path d={d} fill="currentColor" />
    </svg>
  );
}
