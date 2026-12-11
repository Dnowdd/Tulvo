import { bankInitials } from "@/lib/account-types";

const BRANDS: [RegExp, string, string][] = [
  [/nubank|\bnu\b/, "#820ad1", "#fff"],
  [/ita[uú]/, "#ec7000", "#fff"],
  [/inter\b/, "#ff7a00", "#fff"],
  [/bradesco/, "#cc092f", "#fff"],
  [/santander/, "#ec0000", "#fff"],
  [/banco do brasil|\bbb\b/, "#fcfc30", "#003d8f"],
  [/caixa/, "#005ca9", "#fff"],
  [/\bc6\b/, "#1d1d1b", "#fff"],
  [/picpay/, "#11c76f", "#fff"],
  [/mercado pago/, "#00b1ea", "#fff"],
  [/btg/, "#05132a", "#fff"],
  [/xp\b/, "#111", "#fff"],
  [/sicoob/, "#003641", "#c9d200"],
  [/sicredi/, "#3fa110", "#fff"],
  [/neon/, "#00e5ff", "#0b2b3c"],
  [/pagbank|pagseguro/, "#00a868", "#fff"],
  [/will/, "#ffd900", "#111"],
];

function brandFor(bank: string) {
  const key = bank.toLowerCase();
  return BRANDS.find(([re]) => re.test(key));
}

export function BankBadge({ bank, hue = 218, size = 34 }: { bank: string; hue?: number; size?: number }) {
  const brand = brandFor(bank);
  const style = brand
    ? { background: brand[1], color: brand[2] }
    : { background: `oklch(0.62 0.1 ${hue} / 0.16)`, color: `oklch(0.5 0.12 ${hue})` };
  return (
    <span
      aria-hidden="true"
      className="flex flex-none items-center justify-center rounded-[30%] font-display font-bold tracking-[0.01em]"
      style={{ ...style, width: size, height: size, fontSize: Math.round(size * 0.36) }}
    >
      {bankInitials(bank)}
    </span>
  );
}
