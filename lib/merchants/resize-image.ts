import { MERCHANT_IMAGE_MAX_BYTES } from "@/lib/merchants/types";

export type LogoErrorCode = "notImage" | "imageTooLarge" | "unreadable";

export class LogoError extends Error {
  constructor(readonly code: LogoErrorCode) {
    super(code);
  }
}

export async function resizeLogo(file: File, size = 160) {
  if (!file.type.startsWith("image/")) throw new LogoError("notImage");
  if (file.size > 8_000_000) throw new LogoError("imageTooLarge");
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new LogoError("unreadable");
  });
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new LogoError("unreadable");
  const side = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - side) / 2;
  const sy = (bitmap.height - side) / 2;
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, size, size);
  bitmap.close();
  let url = canvas.toDataURL("image/webp", 0.86);
  if (!url.startsWith("data:image/webp")) url = canvas.toDataURL("image/png");
  if ((url.length * 3) / 4 > MERCHANT_IMAGE_MAX_BYTES) url = canvas.toDataURL("image/jpeg", 0.8);
  return url;
}
