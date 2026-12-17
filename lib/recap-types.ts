export interface RecapMerchant {
  id: string;
  name: string;
  color: string | null;
  iconPath: string | null;
  imageUrl: string | null;
}

export interface RecapMonth {
  month: number;
  spent: number;
}

export interface RecapCategory {
  name: string | null;
  spent: number;
  share: number;
}

export interface RecapMerchantStat {
  merchant: RecapMerchant;
  visits: number;
  spent: number;
}

export interface RecapPurchase {
  description: string;
  amount: number;
  date: string;
  merchant: RecapMerchant | null;
}

export interface RecapSubscriptions {
  total: number;
  charges: number;
  services: number;
}

export interface RecapJars {
  start: number;
  end: number;
  growth: number;
  deposited: number;
}

export interface RecapNetWorth {
  start: number;
  end: number;
  change: number;
  changePct: number | null;
  series: number[];
}

export interface RecapData {
  year: number;
  inProgress: boolean;
  enough: boolean;
  entries: number;
  totals: { spent: number; income: number; saved: number; savingsRate: number | null };
  months: RecapMonth[];
  mostMonth: number | null;
  leastMonth: number | null;
  categories: RecapCategory[];
  favoriteMerchant: RecapMerchantStat | null;
  topMerchant: RecapMerchantStat | null;
  biggestPurchase: RecapPurchase | null;
  subscriptions: RecapSubscriptions | null;
  goalsReached: string[];
  jars: RecapJars | null;
  netWorth: RecapNetWorth | null;
}

export interface RecapPageData {
  years: number[];
  recap: RecapData;
}
