"use client";

import { useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Modal } from "@/components/ui/Modal";
import { Money } from "@/components/ui/Money";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { approvePluggyCardAdjustment, loadPluggyCardAdjustment } from "@/lib/actions/pluggy-card-adjustments";
import { btn, btnAccent } from "@/lib/ui";

type Input = Parameters<typeof loadPluggyCardAdjustment>[0];
type Review = Extract<Awaited<ReturnType<typeof loadPluggyCardAdjustment>>, { ok: true }>["data"];
const newFee = "new-fee";

export function PluggyCardAdjustmentReview({
  input,
  onClose,
  onApproved,
}: {
  input: Input;
  onClose: () => void;
  onApproved: () => void;
}) {
  const t = useTranslations("pluggyInvoices.adjustments");
  const errors = useTranslations("pluggyInvoices.errors");
  const format = useFormatter();
  const [review, setReview] = useState<Review | null>(null);
  const [expenseChoice, setExpenseChoice] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { cardId, billId, externalId } = input;

  useEffect(() => {
    let active = true;
    void loadPluggyCardAdjustment({ cardId, billId, externalId })
      .then((result) => {
        if (!active) return;
        if (result.ok) setReview(result.data);
        else setError(result.error);
      })
      .catch(() => {
        if (active) setError(errors("adjustmentFailed"));
      });
    return () => {
      active = false;
    };
  }, [billId, cardId, errors, externalId]);

  const select = review?.candidates.find(({ id }) => id === expenseChoice);
  const refund = review?.kind === "refund";
  const amount = Math.abs(review?.amountCents ?? 0);
  const canApprove =
    review &&
    !review.alreadyLinked &&
    (refund ? select && amount <= select.availableCents : !review.candidates.length || Boolean(expenseChoice));
  const date = (day: string) => format.dateTime(new Date(day), { dateStyle: "medium", timeZone: "UTC" });

  async function approve() {
    if (!canApprove || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await approvePluggyCardAdjustment({
        cardId,
        billId,
        externalId,
        version: review.version,
        ...(refund ? { originalExpenseId: expenseChoice } : select ? { existingExpenseId: select.id } : {}),
      });
      if (result.ok) onApproved();
      else setError(result.error);
    } catch {
      setError(errors("adjustmentFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={t("title")} onClose={onClose} busy={busy}>
      <div className="grid min-w-0 gap-4">
        {!review && !error && (
          <p role="status" className="text-sm text-muted">
            {t("loading")}
          </p>
        )}
        {review && (
          <>
            <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2 rounded-field bg-surface-2 p-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold wrap-anywhere">{review.description}</p>
                <time className="text-xs text-muted" dateTime={review.date}>
                  {date(review.date)}
                </time>
              </div>
              <Money value={review.amountCents / 100} size={16} />
            </div>
            {review.alreadyLinked ? (
              <p role="status" className="text-sm text-muted">
                {t("alreadyLinked")}
              </p>
            ) : review.candidates.length ? (
              <SearchableSelect
                label={t(refund ? "original" : "feeChoice")}
                value={expenseChoice}
                options={[
                  ...(!refund ? [{ value: newFee, label: t("newFee") }] : []),
                  ...review.candidates.map((candidate) => ({
                    value: candidate.id,
                    label: candidate.description,
                    sublabel: [date(candidate.date), ...(candidate.suggested ? [t("suggested")] : [])].join(" · "),
                    disabled: refund && candidate.availableCents < amount,
                  })),
                ]}
                onChange={setExpenseChoice}
                disabled={busy}
                hint={
                  refund
                    ? select
                      ? t(amount === select.availableCents ? "remainingRefund" : "partialRefund")
                      : t("chooseOriginal")
                    : t("chooseFee")
                }
              />
            ) : (
              <p className="text-sm text-muted">{t(refund ? "noEligiblePurchase" : "feeHelp")}</p>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="text-sm text-neg">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={btn} disabled={busy} onClick={onClose}>
            {t("close")}
          </button>
          {review && !review.alreadyLinked && (
            <button type="button" className={btnAccent} disabled={!canApprove || busy} onClick={() => void approve()}>
              {t(busy ? "saving" : "approve")}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
