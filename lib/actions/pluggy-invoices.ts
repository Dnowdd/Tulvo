"use server";

import { getTranslations } from "next-intl/server";
import { isoDay, parseDay } from "@/lib/dates";
import { readPluggyCardSnapshot } from "@/lib/pluggy/card-details";
import { pluggyAllowedUser } from "@/lib/pluggy/connection";
import { buildPluggyInstallments } from "@/lib/pluggy/installments";
import { readPluggyInvoiceEvidence } from "@/lib/pluggy/invoice-evidence";
import {
  invoiceCandidateRanges,
  invoiceComparisonCycle,
  reconcilePluggyInvoice,
  reportedInvoiceOptions,
  type InvoiceLocalExpense,
  type PluggyInvoiceComparison,
  type PluggyInvoiceOption,
} from "@/lib/pluggy/invoice-reconciliation";
import { cardIdentityFilter } from "@/lib/pluggy/sync-card";
import { buildPendingCard } from "@/lib/pluggy/pending-card";
import { prisma } from "@/lib/prisma";

const MAX_LOCAL_ROWS = 3_000;

type Result =
  | {
      ok: true;
      data: {
        card: { id: string; name: string };
        bills: PluggyInvoiceOption[];
        selected: PluggyInvoiceComparison | null;
        cacheStatus: "complete" | "partial" | "empty";
        collectedAt: string | null;
        installments: ReturnType<typeof buildPluggyInstallments>;
        pendingPurchases: ReturnType<typeof buildPendingCard>;
      };
    }
  | { ok: false; error: string };

function invoiceExpense(entry: {
  id: string;
  date: Date;
  description: string;
  amount: { times: (multiplier: number) => { toNumber: () => number } };
}): InvoiceLocalExpense {
  return {
    id: entry.id,
    day: isoDay(entry.date),
    description: entry.description,
    amountCents: entry.amount.times(100).toNumber(),
  };
}

const expenseFields = { id: true, date: true, description: true, amount: true } as const;
const identityFields = { externalId: true, sourcePluggyId: true } as const;

export async function loadPluggyInvoiceReconciliation({
  cardId,
  billId,
}: {
  cardId: string;
  billId?: string;
}): Promise<Result> {
  const user = await pluggyAllowedUser();
  const t = await getTranslations("pluggyInvoices.errors");
  const unavailable = { ok: false as const, error: t("unavailable") };
  if (!user || !/^[\w-]{1,100}$/.test(cardId)) return unavailable;

  try {
    const link = await prisma.pluggyLink.findFirst({
      where: { userId: user.id, creditCardId: cardId, creditCard: { is: { userId: user.id, archivedAt: null } } },
      select: {
        itemId: true,
        providerAccountId: true,
        settings: { select: { itemIds: true } },
        creditCard: { select: { id: true, name: true } },
        billReconciliationSnapshot: true,
        cardSnapshot: true,
      },
    });
    if (!link?.creditCard || !link.settings.itemIds.includes(link.itemId)) return unavailable;

    const evidence = readPluggyInvoiceEvidence(link.billReconciliationSnapshot, link);
    const bills = evidence
      ? reportedInvoiceOptions(evidence)
      : (readPluggyCardSnapshot(link.cardSnapshot)?.bills.data ?? [])
          .map((bill) => ({
            id: bill.id,
            dueDay: bill.dueDate,
            closingDay: bill.closingDate,
            totalCents: Math.round(bill.total * 100),
          }))
          .filter(({ totalCents }) => Number.isSafeInteger(totalCents));
    const bill = bills.find(({ id }) => id === billId) ?? bills[0];
    let selected: PluggyInvoiceComparison | null = null;
    let cacheStatus: Extract<Result, { ok: true }>["data"]["cacheStatus"] = evidence
      ? evidence.complete
        ? "complete"
        : "partial"
      : "empty";
    if (bill) {
      const rows = evidence?.rows.filter(({ billId }) => billId === bill.id) ?? [];
      const bounds = invoiceCandidateRanges(rows, invoiceComparisonCycle(bill, bills));
      const [identities, expenses] = await Promise.all([
        rows.length
          ? prisma.pluggyCardTransaction.findMany({
              where: { creditCardId: cardId, ...cardIdentityFilter(rows) },
              select: {
                ...identityFields,
                cardExpenseId: true,
                matchReason: true,
                cardExpense: { select: { ...expenseFields, userId: true, cardId: true } },
              },
            })
          : [],
        bounds.length
          ? prisma.cardExpense.findMany({
              where: {
                userId: user.id,
                cardId,
                OR: bounds.map(({ fromDay, toDay }) => ({ date: { gte: parseDay(fromDay), lte: parseDay(toDay) } })),
              },
              select: { ...expenseFields, pluggyTransaction: { select: identityFields } },
              orderBy: [{ date: "desc" }, { id: "asc" }],
              take: MAX_LOCAL_ROWS + 1,
            })
          : [],
      ]);
      const localComplete = expenses.length <= MAX_LOCAL_ROWS;
      selected = reconcilePluggyInvoice({
        bill,
        bills,
        evidence,
        identities: identities.map(({ cardExpense, ...identity }) => ({
          ...identity,
          local: cardExpense?.userId === user.id && cardExpense.cardId === cardId ? invoiceExpense(cardExpense) : null,
        })),
        local: expenses
          .slice(0, MAX_LOCAL_ROWS)
          .map((entry) => ({ ...invoiceExpense(entry), identity: entry.pluggyTransaction })),
        localComplete,
      });
      if (!localComplete) cacheStatus = "partial";
    }
    return {
      ok: true,
      data: {
        card: link.creditCard,
        bills,
        selected,
        cacheStatus,
        collectedAt: evidence?.collectedAt ?? null,
        installments: buildPluggyInstallments(evidence),
        pendingPurchases: buildPendingCard(evidence, link.billReconciliationSnapshot),
      },
    };
  } catch {
    return unavailable;
  }
}
