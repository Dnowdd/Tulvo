import { createHash } from "node:crypto";
import { normalizeCardDescription, type CardReviewRow } from "./sync-review";

export function cardSourceVersion(row: CardReviewRow & { installment?: boolean }) {
  return (
    row.sourceVersion ??
    createHash("sha256")
      .update(
        JSON.stringify([
          row.date,
          row.amountCents,
          normalizeCardDescription(row.description),
          row.issue === "refund",
          row.installment === true,
        ]),
      )
      .digest("base64url")
  );
}
