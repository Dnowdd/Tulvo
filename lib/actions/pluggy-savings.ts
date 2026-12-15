"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { getPluggyConnection, pluggyAllowedUser, pluggyFailure, pluggyOff } from "@/lib/pluggy/connection";
import {
  createSavingsView,
  currentSavingsInvestments,
  readSavingsItems,
  type PluggySavingsItem,
  type PluggySavingsSection,
  type PluggySavingsSnapshot,
  type PluggySavingsView,
} from "@/lib/pluggy/savings";
import { fetchPluggyReserves, fetchPluggySavingsInvestments } from "@/lib/pluggy/savings-data";
import { prisma } from "@/lib/prisma";

const AUTO_INTERVAL = 3 * 60 * 60 * 1000;
const MANUAL_INTERVAL = 30 * 1000;

type Result = { ok: true; data: PluggySavingsView | null } | { ok: false; error: string };

export async function updatePluggySavingsLink(input: {
  investmentId: string;
  cofrinhoId: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await pluggyAllowedUser();
  if (!user) return pluggyOff();
  const t = await getTranslations("cofrinhos.pluggy.links");
  if (
    typeof input?.investmentId !== "string" ||
    input.investmentId.length > 255 ||
    (input.cofrinhoId !== null &&
      (typeof input.cofrinhoId !== "string" || !input.cofrinhoId || input.cofrinhoId.length > 255))
  ) {
    return { ok: false, error: t("saveError") };
  }
  const { investmentId, cofrinhoId } = input;
  const itemId = investmentId.split(":", 1)[0];

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const settings = await tx.pluggySettings.findUnique({
          where: { userId: user.id },
          select: { clientId: true, itemIds: true, savingsSnapshot: true },
        });
        if (!settings?.itemIds.includes(itemId) || investmentId.length <= itemId.length + 1) return "investmentError";

        const key = { userId: user.id, itemId, investmentId };
        if (cofrinhoId === null) {
          await tx.pluggySavingsLink.deleteMany({ where: key });
          return null;
        }

        const holding = await tx.pluggyInvestmentLink.findFirst({
          where: { ...key, clientId: settings.clientId, holding: { archivedAt: null } },
          select: { holdingId: true },
        });
        if (holding) return "portfolioConflict";

        const [item] = readSavingsItems(settings.savingsSnapshot, settings.clientId, [itemId]);
        const entry = item && currentSavingsInvestments(item).find((entry) => entry.id === investmentId);
        if (!entry) return "investmentError";
        const cofrinho = await tx.cofrinho.findFirst({
          where: { id: cofrinhoId, userId: user.id, archivedAt: null },
          select: { id: true },
        });
        if (!cofrinho) return "cofrinhoError";

        const data = { cofrinhoId, investmentName: entry.name };
        await tx.pluggySavingsLink.upsert({
          where: { userId_itemId_investmentId: key },
          create: { ...key, ...data },
          update: data,
        });
        return null;
      },
      { isolationLevel: "Serializable" },
    );
    if (result) return { ok: false, error: t(result) };
    revalidatePath("/cofrinhos");
    return { ok: true };
  } catch {
    return { ok: false, error: t("saveError") };
  }
}

export async function refreshPluggySavings(input?: { automatic?: boolean }): Promise<Result> {
  const user = await pluggyAllowedUser();
  if (!user) return pluggyOff();
  const t = await getTranslations("cofrinhos.pluggy");
  const automatic = input?.automatic === true;
  const automaticLink = { autoSync: true, bankAccount: { is: { userId: user.id, archivedAt: null } } };

  try {
    const settings = await prisma.pluggySettings.findUnique({
      where: { userId: user.id },
      select: {
        clientId: true,
        clientSecretEncrypted: true,
        itemIds: true,
        links: { where: automaticLink, select: { itemId: true } },
      },
    });
    if (!settings?.itemIds.length) return automatic ? { ok: true, data: null } : { ok: false, error: t("setupError") };
    const eligibleItems = new Set(settings.links.map(({ itemId }) => itemId));
    const itemIds = automatic ? settings.itemIds.filter((id) => eligibleItems.has(id)) : settings.itemIds;
    if (!itemIds.length) return { ok: true, data: null };

    const scope = {
      userId: user.id,
      clientId: settings.clientId,
      clientSecretEncrypted: settings.clientSecretEncrypted,
      itemIds: { equals: settings.itemIds },
    };
    const checkedAt = new Date();
    const cutoff = new Date(checkedAt.getTime() - (automatic ? AUTO_INTERVAL : MANUAL_INTERVAL));
    const [claim] = await prisma.pluggySettings.updateManyAndReturn({
      where: {
        ...scope,
        OR: [{ savingsCheckedAt: null }, { savingsCheckedAt: { lte: cutoff } }],
        ...(automatic ? { AND: itemIds.map((itemId) => ({ links: { some: { ...automaticLink, itemId } } })) } : {}),
      },
      data: { savingsCheckedAt: checkedAt },
      select: { savingsSnapshot: true },
    });
    if (!claim) return automatic ? { ok: true, data: null } : { ok: false, error: t("busyError") };

    const previous = new Map(
      readSavingsItems(claim.savingsSnapshot, settings.clientId, settings.itemIds).map((item) => [item.itemId, item]),
    );
    async function saveSnapshot() {
      const savingsSnapshot: PluggySavingsSnapshot = {
        clientId: scope.clientId,
        items: [...previous.values()],
      };
      const saved = await prisma.pluggySettings.updateMany({
        where: { ...scope, savingsCheckedAt: checkedAt },
        data: { savingsSnapshot },
      });
      return saved.count ? savingsSnapshot : null;
    }

    let connection: Awaited<ReturnType<typeof getPluggyConnection>>;
    try {
      connection = await getPluggyConnection(user.id);
    } catch (error) {
      for (const itemId of itemIds) {
        const prior = previous.get(itemId);
        previous.set(itemId, {
          itemId,
          checkedAt: checkedAt.toISOString(),
          reserves: prior?.reserves ?? null,
          investments: prior?.investments ?? null,
        });
      }
      await saveSnapshot();
      throw error;
    }
    if (
      !connection ||
      connection.clientId !== settings.clientId ||
      connection.itemIds.length !== settings.itemIds.length ||
      settings.itemIds.some((id) => !connection.itemIds.includes(id))
    )
      return { ok: false, error: t("setupError") };

    const reports = await Promise.all(
      itemIds.map(async (itemId) => {
        const prior = previous.get(itemId);
        const [reserves, investments] = await Promise.allSettled([
          fetchPluggyReserves(connection.apiKey, itemId),
          fetchPluggySavingsInvestments(connection.apiKey, itemId),
        ]);
        const section = (
          result: PromiseSettledResult<PluggySavingsSection["entries"]>,
          fallback: PluggySavingsSection | null | undefined,
        ): PluggySavingsSection | null =>
          result.status === "fulfilled"
            ? { fetchedAt: new Date().toISOString(), entries: result.value }
            : (fallback ?? null);
        const item: PluggySavingsItem = {
          itemId,
          checkedAt: checkedAt.toISOString(),
          reserves: section(reserves, prior?.reserves),
          investments: section(investments, prior?.investments),
        };
        return { item, succeeded: reserves.status === "fulfilled" || investments.status === "fulfilled" };
      }),
    );
    for (const { item } of reports) previous.set(item.itemId, item);
    const savingsSnapshot = await saveSnapshot();
    if (!savingsSnapshot) return { ok: false, error: t("setupError") };

    revalidatePath("/cofrinhos");
    if (!reports.some(({ succeeded }) => succeeded)) return { ok: false, error: t("refreshError") };
    return { ok: true, data: createSavingsView({ ...settings, savingsSnapshot, savingsCheckedAt: checkedAt }) };
  } catch (error) {
    revalidatePath("/cofrinhos");
    return pluggyFailure(error, t("refreshError"));
  }
}
