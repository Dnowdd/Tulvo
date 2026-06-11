export type TransactionKind = "in" | "out" | "move";

export interface TrendPeriod {
  label: string;
  caption: string;
  points: number[];
  xlabels: string[];
  deltaAbs: number;
  deltaPct: number;
}

export interface Account {
  name: string;
  bank: string;
  balance: number;
  initial: string;
  type: string;
  number: string;
  hue: number;
  spark: number[];
}

export interface CardTransaction {
  date: string;
  desc: string;
  cat: string;
  amount: number;
}

export interface CreditCard {
  name: string;
  brand: string;
  last4: string;
  used: number;
  limit: number;
  due: string;
  close: string;
  hue: number;
  txns: CardTransaction[];
}

export interface HoldingSummary {
  name: string;
  type: string;
  value: number;
  change: number;
}

export interface Holding extends HoldingSummary {
  invested: number;
  rent: number;
}

export interface PortfolioClass {
  name: string;
  value: number;
  donut: number;
}

export interface Goal {
  name: string;
  current: number;
  target: number;
  tag: string;
  monthly: number;
}

export interface Cofrinho {
  name: string;
  balance: number;
  target: number | null;
  rule: string;
  yield: string;
  hue: number;
  icon: "shield" | "plane" | "gift" | "coin";
}

export interface RecentTransaction {
  date: string;
  desc: string;
  cat: string;
  acct: string;
  amount: number;
  kind: TransactionKind;
}

export interface StatementEntry {
  day: string;
  wd: string;
  desc: string;
  cat: string;
  acct: string;
  amount: number;
  kind: TransactionKind;
}

export interface MonthlyFlow {
  m: string;
  income: number;
  expense: number;
}

export interface CategorySpend {
  name: string;
  value: number;
}

export interface CategoryTrend extends CategorySpend {
  prev: number;
}

export const user = {
  name: "Rafael Figueiredo",
  first: "Rafael",
  initials: "RF",
  plan: "Plano Premium",
  dateLabel: "Terça, 9 de junho",
};

export const netWorth = 284750;

export const trends: Record<"mes" | "ano" | "tudo", TrendPeriod> = {
  mes: {
    label: "Mês",
    caption: "nos últimos 30 dias",
    points: [278070, 277240, 279400, 280050, 279600, 281180, 282040, 281460, 283120, 283880, 283160, 284080, 284210, 284750],
    xlabels: ["10 mai", "15", "20", "25", "31", "05 jun", "09"],
    deltaAbs: 6680,
    deltaPct: 2.4,
  },
  ano: {
    label: "Ano",
    caption: "nos últimos 12 meses",
    points: [241300, 245900, 244100, 250800, 253200, 258900, 261400, 266800, 270100, 274900, 278070, 284750],
    xlabels: ["jul", "set", "nov", "jan", "mar", "jun"],
    deltaAbs: 43450,
    deltaPct: 18.0,
  },
  tudo: {
    label: "Tudo",
    caption: "desde 2021",
    points: [121000, 158400, 196700, 231500, 268900, 284750],
    xlabels: ["2021", "2022", "2023", "2024", "2025", "2026"],
    deltaAbs: 163750,
    deltaPct: 135.3,
  },
};

export const month = {
  income: 18420,
  expense: 11960,
  free: 6460,
  incomePrev: 17890,
  expensePrev: 12640,
};

export const categories: CategorySpend[] = [
  { name: "Moradia", value: 3980 },
  { name: "Alimentação", value: 2540 },
  { name: "Transporte", value: 1620 },
  { name: "Lazer", value: 1380 },
  { name: "Saúde", value: 1240 },
  { name: "Outros", value: 1200 },
];

export const accounts: Account[] = [
  { name: "Conta Corrente", bank: "Banco Premium", balance: 12480.3, initial: "BP", type: "Conta corrente", number: "•••• 4471", hue: 256, spark: [11200, 11850, 11500, 12100, 11750, 12010, 12480] },
  { name: "Conta Digital", bank: "Carteira Azul", balance: 8765.1, initial: "CA", type: "Conta digital", number: "•••• 0192", hue: 218, spark: [9200, 8900, 9150, 8600, 8980, 8720, 8765] },
  { name: "Poupança", bank: "Banco Premium", balance: 25400.0, initial: "BP", type: "Poupança", number: "•••• 7785", hue: 158, spark: [24200, 24450, 24700, 24950, 25120, 25280, 25400] },
  { name: "Conta Conjunta", bank: "Cooperativa União", balance: 4310.75, initial: "CU", type: "Conta conjunta", number: "•••• 3320", hue: 280, spark: [3800, 4100, 3920, 4220, 4050, 4180, 4310] },
];

export const cards: CreditCard[] = [
  {
    name: "Platinum",
    brand: "Visa",
    last4: "4417",
    used: 3240.55,
    limit: 12000,
    due: "10 jun",
    close: "03 jun",
    hue: 256,
    txns: [
      { date: "09 jun", desc: "Uber", cat: "Transporte", amount: -32.4 },
      { date: "09 jun", desc: "Café Origem", cat: "Alimentação", amount: -18.0 },
      { date: "07 jun", desc: "Posto Ipê — combustível", cat: "Transporte", amount: -210.0 },
      { date: "06 jun", desc: "Livraria Cultura", cat: "Lazer", amount: -132.0 },
      { date: "05 jun", desc: "Amazon — eletrônicos", cat: "Outros", amount: -389.9 },
    ],
  },
  {
    name: "Black",
    brand: "Mastercard",
    last4: "0982",
    used: 1870.2,
    limit: 25000,
    due: "18 jun",
    close: "11 jun",
    hue: 262,
    txns: [
      { date: "08 jun", desc: "Assinatura streaming", cat: "Lazer", amount: -39.9 },
      { date: "07 jun", desc: "Restaurante Tonno", cat: "Alimentação", amount: -168.5 },
      { date: "07 jun", desc: "Cinema Lumière", cat: "Lazer", amount: -68.0 },
      { date: "03 jun", desc: "Mercado Livre — fone", cat: "Outros", amount: -249.0 },
      { date: "02 jun", desc: "Spotify Family", cat: "Lazer", amount: -34.9 },
    ],
  },
];

export const investmentsOverview = {
  total: 156300,
  deltaPct: 1.8,
  holdings: [
    { name: "Tesouro Selic", type: "Renda fixa", value: 58200, change: 0.9 },
    { name: "CDB Liquidez", type: "Renda fixa", value: 34800, change: 1.1 },
    { name: "Ações", type: "Renda variável", value: 28900, change: 3.4 },
    { name: "Fundos Imob.", type: "FIIs", value: 21400, change: -0.6 },
    { name: "Cripto", type: "Alternativo", value: 13000, change: 5.2 },
  ] satisfies HoldingSummary[],
};

export const portfolio = {
  total: 156300,
  invested: 142800,
  profit: 13500,
  profitPct: 9.45,
  dayPct: 1.8,
  monthPct: 2.6,
  history: [128400, 131200, 130100, 135600, 138900, 141200, 144700, 147300, 149800, 152100, 153900, 156300],
  classes: [
    { name: "Renda fixa", value: 93000, donut: 0 },
    { name: "Renda variável", value: 28900, donut: 2 },
    { name: "Fundos imobiliários", value: 21400, donut: 3 },
    { name: "Cripto", value: 13000, donut: 4 },
  ] satisfies PortfolioClass[],
  holdings: [
    { name: "Tesouro Selic 2029", type: "Renda fixa", value: 58200, invested: 55400, change: 0.9, rent: 5.05 },
    { name: "CDB Liquidez Diária", type: "Renda fixa", value: 34800, invested: 33200, change: 1.1, rent: 4.82 },
    { name: "Carteira de Ações", type: "Renda variável", value: 28900, invested: 25100, change: 3.4, rent: 15.14 },
    { name: "Fundos Imobiliários", type: "FIIs", value: 21400, invested: 21800, change: -0.6, rent: -1.83 },
    { name: "Bitcoin & Ethereum", type: "Cripto", value: 13000, invested: 7300, change: 5.2, rent: 78.08 },
  ] satisfies Holding[],
};

export const goals: Goal[] = [
  { name: "Reserva de emergência", current: 18400, target: 30000, tag: "Cofrinho", monthly: 800 },
  { name: "Viagem Europa", current: 7400, target: 20000, tag: "Meta", monthly: 600 },
  { name: "Carro novo", current: 12600, target: 60000, tag: "Meta", monthly: 1000 },
];

export const cofrinhos: Cofrinho[] = [
  { name: "Reserva de emergência", balance: 18400, target: 30000, rule: "R$ 800/mês · automático", yield: "100% CDI", hue: 158, icon: "shield" },
  { name: "Viagem Europa", balance: 7400, target: 20000, rule: "R$ 600/mês · automático", yield: "100% CDI", hue: 256, icon: "plane" },
  { name: "Troco arredondado", balance: 1240, target: null, rule: "Arredonda cada compra", yield: "100% CDI", hue: 280, icon: "coin" },
  { name: "Presentes & Natal", balance: 980, target: 3000, rule: "R$ 150/mês", yield: "100% CDI", hue: 28, icon: "gift" },
];

export const recentTransactions: RecentTransaction[] = [
  { date: "09 jun", desc: "Supermercado Pão Dourado", cat: "Alimentação", acct: "Conta Digital", amount: -284.9, kind: "out" },
  { date: "08 jun", desc: "Salário — Acme Ltda", cat: "Receita", acct: "Conta Corrente", amount: 9200.0, kind: "in" },
  { date: "08 jun", desc: "Assinatura streaming", cat: "Lazer", acct: "Cartão Black", amount: -39.9, kind: "out" },
  { date: "07 jun", desc: "Posto Ipê — combustível", cat: "Transporte", acct: "Cartão Platinum", amount: -210.0, kind: "out" },
  { date: "06 jun", desc: "Aplicação Tesouro Selic", cat: "Investimento", acct: "Conta Corrente", amount: -1500.0, kind: "move" },
  { date: "05 jun", desc: "Farmácia Bem-Estar", cat: "Saúde", acct: "Conta Digital", amount: -126.4, kind: "out" },
];

export const statement: StatementEntry[] = [
  { day: "09 jun", wd: "Terça-feira", desc: "Supermercado Pão Dourado", cat: "Alimentação", acct: "Conta Digital", amount: -284.9, kind: "out" },
  { day: "09 jun", wd: "Terça-feira", desc: "Uber — corrida centro", cat: "Transporte", acct: "Cartão Platinum", amount: -32.4, kind: "out" },
  { day: "09 jun", wd: "Terça-feira", desc: "Café Origem", cat: "Alimentação", acct: "Cartão Platinum", amount: -18.0, kind: "out" },
  { day: "08 jun", wd: "Segunda-feira", desc: "Salário — Acme Ltda", cat: "Receita", acct: "Conta Corrente", amount: 9200.0, kind: "in" },
  { day: "08 jun", wd: "Segunda-feira", desc: "Academia PowerFit", cat: "Saúde", acct: "Conta Corrente", amount: -119.9, kind: "out" },
  { day: "08 jun", wd: "Segunda-feira", desc: "Assinatura streaming", cat: "Lazer", acct: "Cartão Black", amount: -39.9, kind: "out" },
  { day: "07 jun", wd: "Domingo", desc: "Posto Ipê — combustível", cat: "Transporte", acct: "Cartão Platinum", amount: -210.0, kind: "out" },
  { day: "07 jun", wd: "Domingo", desc: "Restaurante Tonno", cat: "Alimentação", acct: "Cartão Black", amount: -168.5, kind: "out" },
  { day: "07 jun", wd: "Domingo", desc: "Cinema Lumière", cat: "Lazer", acct: "Cartão Black", amount: -68.0, kind: "out" },
  { day: "06 jun", wd: "Sábado", desc: "Aplicação Tesouro Selic", cat: "Investimento", acct: "Conta Corrente", amount: -1500.0, kind: "move" },
  { day: "06 jun", wd: "Sábado", desc: "Feira Orgânica", cat: "Alimentação", acct: "Conta Digital", amount: -94.3, kind: "out" },
  { day: "06 jun", wd: "Sábado", desc: "Livraria Cultura", cat: "Lazer", acct: "Cartão Platinum", amount: -132.0, kind: "out" },
  { day: "05 jun", wd: "Sexta-feira", desc: "Transferência recebida — Aluguel", cat: "Receita", acct: "Conta Corrente", amount: 2400.0, kind: "in" },
  { day: "05 jun", wd: "Sexta-feira", desc: "Conta de luz — Enel", cat: "Moradia", acct: "Conta Corrente", amount: -187.6, kind: "out" },
  { day: "05 jun", wd: "Sexta-feira", desc: "Farmácia Bem-Estar", cat: "Saúde", acct: "Conta Digital", amount: -126.4, kind: "out" },
  { day: "04 jun", wd: "Quinta-feira", desc: "Internet — FiberNet", cat: "Moradia", acct: "Conta Corrente", amount: -119.9, kind: "out" },
  { day: "04 jun", wd: "Quinta-feira", desc: "Padaria do Zé", cat: "Alimentação", acct: "Conta Digital", amount: -27.5, kind: "out" },
  { day: "03 jun", wd: "Quarta-feira", desc: "Pagamento fatura Platinum", cat: "Cartões", acct: "Conta Corrente", amount: -2980.0, kind: "move" },
  { day: "03 jun", wd: "Quarta-feira", desc: "Mercado Livre — fone", cat: "Outros", acct: "Cartão Black", amount: -249.0, kind: "out" },
  { day: "02 jun", wd: "Terça-feira", desc: "Condomínio Ed. Aurora", cat: "Moradia", acct: "Conta Corrente", amount: -890.0, kind: "out" },
  { day: "02 jun", wd: "Terça-feira", desc: "Spotify Family", cat: "Lazer", acct: "Cartão Black", amount: -34.9, kind: "out" },
  { day: "01 jun", wd: "Segunda-feira", desc: "Dividendos FIIs", cat: "Receita", acct: "Conta Corrente", amount: 312.8, kind: "in" },
  { day: "01 jun", wd: "Segunda-feira", desc: "Estacionamento mensal", cat: "Transporte", acct: "Conta Digital", amount: -245.0, kind: "out" },
];

export const monthlyFlow: MonthlyFlow[] = [
  { m: "Dez", income: 16800, expense: 12900 },
  { m: "Jan", income: 17200, expense: 12100 },
  { m: "Fev", income: 17890, expense: 12640 },
  { m: "Mar", income: 18100, expense: 11800 },
  { m: "Abr", income: 17600, expense: 13200 },
  { m: "Mai", income: 18420, expense: 11960 },
];

export const categoriesTrend: CategoryTrend[] = [
  { name: "Moradia", value: 3980, prev: 3980 },
  { name: "Alimentação", value: 2540, prev: 2310 },
  { name: "Transporte", value: 1620, prev: 1840 },
  { name: "Lazer", value: 1380, prev: 1120 },
  { name: "Saúde", value: 1240, prev: 1390 },
  { name: "Outros", value: 1200, prev: 980 },
];

export const allCategories = ["Alimentação", "Moradia", "Transporte", "Lazer", "Saúde", "Outros", "Receita", "Investimento", "Cartões"];

export const allAccounts = ["Conta Corrente", "Conta Digital", "Poupança", "Conta Conjunta", "Cartão Platinum", "Cartão Black"];
