import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { ExtratoView } from "@/components/views/ExtratoView";
import { getCategories } from "@/lib/categories";
import { getBankAccounts } from "@/lib/bank-accounts";
import { getCardStatementEntries } from "@/lib/cards";
import { countUncategorized } from "@/lib/ai/categorize-data";
import { getAiStatus } from "@/lib/ai/client";
import { pluggyMode, UUID_PATTERN } from "@/lib/pluggy/config";
import { getPluggyStatus } from "@/lib/pluggy/status";
import { getStatementOptions } from "@/lib/statement-options";
import { requireUser } from "@/lib/session";
import { getStatement, type StatementFilters } from "@/lib/transactions";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("extrato");
  return { title: t("meta.title") };
}

interface ExtratoSearchParams {
  importar?: string;
  q?: string;
  categoria?: string;
  tag?: string;
  conta?: string;
  tipo?: string;
  cartao?: string;
  mes?: string;
  source?: string;
  pluggyAccount?: string;
  pluggyReview?: string;
  desde?: string;
}

export default async function ExtratoPage({ searchParams }: { searchParams: Promise<ExtratoSearchParams> }) {
  const user = await requireUser();
  const locale = await getLocale();
  const params = await searchParams;
  const filters: StatementFilters = {
    q: params.q?.trim() || undefined,
    categoryId: params.categoria || undefined,
    tagId: params.tag || undefined,
    accountId: params.conta || undefined,
    type: params.tipo === "entradas" || params.tipo === "saidas" ? params.tipo : undefined,
    month: params.mes || undefined,
  };
  const includeCards = params.cartao === "1";

  const [{ entries, stats, total }, cardEntries, categories, accounts, options, ai, pluggy, uncategorized] =
    await Promise.all([
      getStatement(user.id, filters, locale),
      includeCards ? getCardStatementEntries(user.id, filters, locale) : Promise.resolve([]),
      getCategories(user.id),
      getBankAccounts(user.id),
      getStatementOptions(user.id),
      getAiStatus(user),
      getPluggyStatus(user),
      countUncategorized(user.id),
    ]);

  return (
    <ExtratoView
      initialPluggyAccountId={
        typeof params.pluggyAccount === "string" && UUID_PATTERN.test(params.pluggyAccount)
          ? params.pluggyAccount
          : undefined
      }
      initialPluggyFrom={
        typeof params.desde === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.desde) ? params.desde : undefined
      }
      pluggyReviewLinkId={
        typeof params.pluggyReview === "string" && /^[\w-]{1,100}$/.test(params.pluggyReview)
          ? params.pluggyReview
          : undefined
      }
      entries={entries}
      cardEntries={cardEntries}
      stats={stats}
      total={total}
      includeCards={includeCards}
      categories={categories.map((c) => ({ id: c.id, name: c.name, hue: c.hue, kind: c.kind }))}
      accounts={accounts.map((a) => ({ id: a.id, name: a.name, bank: a.bank, balance: a.balance }))}
      cards={options.cards}
      cofrinhos={options.cofrinhos}
      tags={options.tags}
      filters={filters}
      ai={ai.available}
      uncategorized={uncategorized}
      pluggy={pluggyMode(pluggy)}
    />
  );
}
