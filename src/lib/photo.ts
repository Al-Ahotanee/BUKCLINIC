// Shared client-side photo pipeline: resize to <=320 px and encode as a JPEG data URL.

/** Reads an image file, keeps the aspect ratio, resizes to <=max px and returns a JPEG data URL. */
export async function resizeToDataUrl(file: File, max = 320): Promise<string> {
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
