import { BankAccountType } from "@/lib/generated/prisma/enums";

export const ACCOUNT_TYPE_LABELS: Record<BankAccountType, string> = {
  CORRENTE: "Conta corrente",
  DIGITAL: "Conta digital",
  POUPANCA: "Poupança",
  CONJUNTA: "Conta conjunta",
};

export const ACCOUNT_HUES = [256, 218, 158, 280, 28] as const;

export interface BankAccountDTO {
  id: string;
  name: string;
  bank: string;
  type: BankAccountType;
  last4: string | null;
  hue: number;
  balance: number;
}

export function bankInitials(bank: string) {
  const words = bank.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}
