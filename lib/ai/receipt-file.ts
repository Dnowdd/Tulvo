import { RECEIPT_IMAGE_MAX_BYTES, RECEIPT_IMAGE_MAX_SIDE, RECEIPT_PDF_MAX_BYTES } from "@/lib/ai/receipt";

export type ReceiptFileErrorCode = "unsupported" | "imageTooLarge" | "pdfTooLarge" | "heic" | "unreadable";

export class ReceiptFileError extends Error {
  constructor(readonly code: ReceiptFileErrorCode) {
    super(code);
  }
}

const extension = (name: string) => name.toLowerCase().split(".").pop() ?? "";

export async function prepareReceiptFile(file: File): Promise<File> {
  const ext = extension(file.name);
  if (file.type === "application/pdf" || ext === "pdf") {
    if (file.size > RECEIPT_PDF_MAX_BYTES) throw new ReceiptFileError("pdfTooLarge");
    return file;
  }
  const heic = /image\/hei[cf]/.test(file.type) || ext === "heic" || ext === "heif";
  if (!file.type.startsWith("image/") && !heic) throw new ReceiptFileError("unsupported");
  if (file.size > RECEIPT_IMAGE_MAX_BYTES) throw new ReceiptFileError("imageTooLarge");
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new ReceiptFileError(heic ? "heic" : "unreadable");
  });
  const scale = Math.min(1, RECEIPT_IMAGE_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ReceiptFileError("unreadable");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const encode = (quality: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  let blob = await encode(0.86);
  if (blob && blob.size > 3_500_000) blob = await encode(0.7);
  if (!blob) throw new ReceiptFileError("unreadable");
  return new File([blob], "receipt.jpg", { type: "image/jpeg" });
}
