"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { isoDay, parseDay } from "@/lib/dates";
import { Prisma } from "@/lib/generated/prisma/client";
import { pluggyAllowedUser } from "@/lib/pluggy/connection";
import { investmentLinkInScope } from "@/lib/pluggy/holding-value";
import { readPluggyInvestmentPositions } from "@/lib/pluggy/investment-positions";
import { prisma } from "@/lib/prisma";

type Snapshot = ReturnType<typeof readPluggyInvestmentPositions>;
type Position = Snapshot["items"][number]["positions"][number];
type PositionOption = Position & { status: "ready" | "partial" | "failed" };

type LinkView = {
  holdingId: string;
  investmentId: string;
  investmentName: string;
  useBankValue: boolean;
  bankValueCents: number | null;
  bankDay: string | null;
  bankObservedAt: string | null;
  active: boolean;
};

type ValuationView = { itemId: string; investmentId: string; day: string; valueCents: number };
type LinksResult =
  | {
      ok: true;
      data: {
        configured: boolean;
        checkedAt: string | null;
        positions: PositionOption[];
        links: LinkView[];
        history: Record<string, ValuationView[]>;
        holdingsWithMovementMatches: string[];
      };
    }
  | { ok: false; error: string };
type MutationFailure = "unavailable" | "linkedElsewhere";
type MutationResult = { ok: true } | { ok: false; error: string };
const HISTORY_LIMIT = 31;

function validHoldingId(value: unknown): value is string {
  return typeof value === "string" && /^[\w-]{1,100}$/.test(value);
}

function refreshHoldingViews() {
  revalidatePath("/investimentos");
  revalidatePath("/");
}

function prismaCode(error: unknown) {
  return error && typeof error === "object" && "code" in error ? error.code : null;
}

async function serializable<T>(operation: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(operation, { isolationLevel: "Serializable" });
    } catch (error) {
      if (attempt >= 2 || prismaCode(error) !== "P2034") throw error;
    }
  }
}

export async function loadPluggyInvestmentLinks(): Promise<LinksResult> {
  const user = await pluggyAllowedUser();
  if (!user)
    return {
      ok: true,
      data: {
        configured: false,
        checkedAt: null,
        positions: [],
        links: [],
        history: {},
        holdingsWithMovementMatches: [],
      },
    };
  try {
    const [settings, holdings] = await Promise.all([
      prisma.pluggySettings.findUnique({
        where: { userId: user.id },
        select: {
          clientId: true,
          itemIds: true,
          investmentPositionsSnapshot: true,
          savingsLinks: { where: { cofrinho: { userId: user.id, archivedAt: null } }, select: { investmentId: true } },
        },
      }),
      prisma.holding.findMany({
        where: { userId: user.id, archivedAt: null },
        select: {
          id: true,
          investmentLink: true,
          bankValuations: { orderBy: [{ date: "desc" }, { investmentId: "asc" }], take: HISTORY_LIMIT },
          _count: { select: { investmentMovementMatches: true } },
        },
      }),
    ]);
    const occupied = new Set(settings?.savingsLinks.map(({ investmentId }) => investmentId) ?? []);
    const snapshot = settings
      ? readPluggyInvestmentPositions(settings.investmentPositionsSnapshot, settings.clientId, settings.itemIds)
      : null;
    const positions = (snapshot?.items ?? []).flatMap(({ positions, status }) =>
      positions.filter(({ id }) => !occupied.has(id)).map((position) => ({ ...position, status })),
    );
    const links = holdings.flatMap(({ investmentLink: link }) =>
      link
        ? [
            {
              holdingId: link.holdingId,
              investmentId: link.investmentId,
              investmentName: link.investmentName,
              useBankValue: link.useBankValue,
              bankValueCents: link.bankValue === null ? null : Math.round(link.bankValue.toNumber() * 100),
              bankDay: link.bankDay ? isoDay(link.bankDay) : null,
              bankObservedAt: link.bankObservedAt?.toISOString() ?? null,
              active: investmentLinkInScope(link, settings),
            },
          ]
        : [],
    );
    const history = Object.fromEntries(
      holdings
        .filter(({ bankValuations }) => bankValuations.length)
        .map(({ id, bankValuations }) => [
          id,
          bankValuations.map(({ itemId, investmentId, date, value }) => ({
            itemId,
            investmentId,
            day: isoDay(date),
            valueCents: Math.round(value.toNumber() * 100),
          })),
        ]),
    );
    return {
      ok: true,
      data: {
        configured: Boolean(settings?.itemIds.length),
        checkedAt: snapshot?.checkedAt ?? null,
        positions,
        links,
        history,
        holdingsWithMovementMatches: holdings
          .filter(({ _count }) => _count.investmentMovementMatches > 0)
          .map(({ id }) => id),
      },
    };
  } catch {
    const t = await getTranslations("pluggyPositions.errors");
    return { ok: false, error: t("load") };
  }
}

export async function updatePluggyInvestmentLink(input: {
  holdingId: string;
  investmentId: string | null;
  useBankValue?: boolean;
}): Promise<MutationResult> {
  const user = await pluggyAllowedUser();
  const t = await getTranslations("pluggyPositions.errors");
  if (
    !user ||
    !validHoldingId(input?.holdingId) ||
    (input.investmentId !== null && (typeof input.investmentId !== "string" || input.investmentId.length > 255)) ||
    (input.useBankValue !== undefined && typeof input.useBankValue !== "boolean")
  )
    return { ok: false, error: t("unavailable") };
  const { holdingId, investmentId, useBankValue } = input;
  try {
    const failure = await serializable<MutationFailure | null>(async (tx) => {
      const holding = await tx.holding.findFirst({
        where: { id: holdingId, userId: user.id, archivedAt: null },
        select: { id: true, investmentLink: true },
      });
      if (!holding) return "unavailable";
      if (investmentId === null) {
        await tx.pluggyInvestmentLink.deleteMany({ where: { holdingId, userId: user.id } });
        return null;
      }
      const settings = await tx.pluggySettings.findUnique({
        where: { userId: user.id },
        select: { clientId: true, itemIds: true, investmentPositionsSnapshot: true },
      });
      if (!settings) return "unavailable";
      const snapshot = readPluggyInvestmentPositions(
        settings.investmentPositionsSnapshot,
        settings.clientId,
        settings.itemIds,
      );
      const position = snapshot.items
        .flatMap(({ status, positions }) => (status === "failed" ? [] : positions))
        .find(({ id }) => id === investmentId);
      if (!position) return "unavailable";

      const scope = { userId: user.id, itemId: position.itemId, investmentId };
      const [savingsLink, otherHolding] = await Promise.all([
        tx.pluggySavingsLink.findFirst({
          where: { ...scope, cofrinho: { userId: user.id, archivedAt: null } },
          select: { investmentId: true },
        }),
        tx.pluggyInvestmentLink.findFirst({
          where: { ...scope, clientId: settings.clientId, holdingId: { not: holdingId } },
          select: { holdingId: true },
        }),
      ]);
      if (savingsLink || otherHolding) return "linkedElsewhere";
      await tx.pluggyInvestmentLink.deleteMany({
        where: { ...scope, clientId: { not: settings.clientId }, holdingId: { not: holdingId } },
      });

      const bankDay = parseDay(position.valueDay);
      const bankObservedAt = new Date(position.observedAt);
      const bankValue = position.balanceCents / 100;
      const prior = holding.investmentLink;
      const sameSource = Boolean(prior && prior.clientId === settings.clientId && prior.investmentId === investmentId);
      const currentBankIsNewer =
        sameSource &&
        prior?.bankDay &&
        (prior.bankDay > bankDay ||
          (prior.bankDay.getTime() === bankDay.getTime() &&
            prior.bankObservedAt &&
            prior.bankObservedAt > bankObservedAt));
      const value = currentBankIsNewer ? {} : { bankDay, bankObservedAt, bankValue };
      const preference = useBankValue ?? (sameSource ? prior?.useBankValue : false) ?? false;
      const fields = {
        ...scope,
        clientId: settings.clientId,
        investmentName: position.name,
        useBankValue: preference,
        ...(sameSource ? {} : { movementsSnapshot: Prisma.DbNull, movementsCheckedAt: null }),
        ...value,
      };

      await tx.pluggyInvestmentLink.upsert({
        where: { holdingId, userId: user.id },
        create: { holdingId, ...fields },
        update: fields,
      });
      if (!currentBankIsNewer) {
        const reference = { holdingId, itemId: scope.itemId, investmentId, date: bankDay };
        await tx.pluggyInvestmentValuation.upsert({
          where: { holdingId_itemId_investmentId_date: reference },
          create: { ...reference, value: bankValue },
          update: { value: bankValue },
        });
      }
      return null;
    });
    if (failure) return { ok: false, error: t(failure) };
    refreshHoldingViews();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: t(prismaCode(error) === "P2002" ? "linkedElsewhere" : "save") };
  }
}

export async function setPluggyInvestmentValueSource(input: {
  holdingId: string;
  useBankValue: boolean;
}): Promise<MutationResult> {
  const user = await pluggyAllowedUser();
  const t = await getTranslations("pluggyPositions.errors");
  if (!user || !validHoldingId(input?.holdingId) || typeof input.useBankValue !== "boolean")
    return { ok: false, error: t("unavailable") };
  const { holdingId, useBankValue } = input;
  try {
    const failure = await serializable<MutationFailure | null>(async (tx) => {
      const link = await tx.pluggyInvestmentLink.findFirst({
        where: { holdingId, userId: user.id, holding: { userId: user.id, archivedAt: null } },
        select: {
          clientId: true,
          itemId: true,
          bankDay: true,
          bankValue: true,
          bankObservedAt: true,
          settings: { select: { clientId: true, itemIds: true } },
        },
      });
      if (
        !link ||
        (useBankValue &&
          (!investmentLinkInScope(link, link.settings) ||
            link.bankValue === null ||
            !link.bankDay ||
            !link.bankObservedAt))
      )
        return "unavailable";
      const updated = await tx.pluggyInvestmentLink.updateMany({
        where: { holdingId, userId: user.id, clientId: link.clientId, itemId: link.itemId },
        data: { useBankValue },
      });
      return updated.count ? null : "unavailable";
    });
    if (failure) return { ok: false, error: t(failure) };
    refreshHoldingViews();
    return { ok: true };
  } catch {
    return { ok: false, error: t("save") };
  }
}
