import { MERCHANT_IMAGE_MAX_BYTES } from "@/lib/merchants/types";

export async function resizeLogo(file: File, size = 160) {
  if (!file.type.startsWith("image/")) throw new Error("Escolha um arquivo de imagem.");
  if (file.size > 8_000_000) throw new Error("A imagem precisa ter até 8 MB.");
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Não foi possível ler a imagem.");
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
