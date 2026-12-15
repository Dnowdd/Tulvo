type BankValue = { toNumber(): number };

type InvestmentLinkValue = {
  clientId: string;
  itemId: string;
  useBankValue: boolean;
  bankValue: BankValue | null;
  bankDay: Date | null;
  bankObservedAt: Date | null;
};

export type HoldingInvestmentScope = { clientId: string; itemIds: string[] };

export const investmentValueFields = {
  clientId: true,
  itemId: true,
  useBankValue: true,
  bankValue: true,
  bankDay: true,
  bankObservedAt: true,
} as const;

export function investmentLinkInScope(
  link: Pick<InvestmentLinkValue, "clientId" | "itemId">,
  scope: HoldingInvestmentScope | null,
) {
  return scope?.clientId === link.clientId && scope.itemIds.includes(link.itemId);
}

export function effectiveHoldingValue(
  holding: { currentValue: BankValue; investmentLink: InvestmentLinkValue | null },
  scope: HoldingInvestmentScope | null,
) {
  const manualValue = holding.currentValue.toNumber();
  const link = holding.investmentLink;
  if (
    link?.useBankValue &&
    link.bankValue !== null &&
    link.bankDay &&
    link.bankObservedAt &&
    investmentLinkInScope(link, scope)
  ) {
    const value = link.bankValue.toNumber();
    if (Number.isFinite(value) && value >= 0) return { value, manualValue, valueSource: "bank" as const };
  }
  return { value: manualValue, manualValue, valueSource: "local" as const };
}
