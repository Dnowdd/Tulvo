import { hashPassword } from "better-auth/crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client";
import { DEFAULT_CATEGORIES } from "../lib/category-defaults";
import { DEMO_EMAIL, DEMO_PASSWORD } from "../lib/demo-config";
import { backfillMerchants } from "./merchant-backfill";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

let seed = 7;
const random = () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};
const between = (min: number, max: number) => Math.round((min + random() * (max - min)) * 100) / 100;
const pick = <T>(items: T[]) => items[Math.floor(random() * items.length)];

const today = new Date();
const utc = (year: number, month: number, day: number) => new Date(Date.UTC(year, month, day));
const daysAgo = (days: number) => utc(today.getFullYear(), today.getMonth(), today.getDate() - days);
const monthDay = (offset: number, day: number) => {
  const base = utc(today.getFullYear(), today.getMonth() + offset, 1);
  const last = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)).getUTCDate();
  return utc(base.getUTCFullYear(), base.getUTCMonth(), Math.min(day, last));
};
const notFuture = (date: Date) => date.getTime() <= daysAgo(0).getTime();

async function main() {
  const existing = await prisma.user.findUnique({ where: { email: DEMO_EMAIL } });
  if (existing) await prisma.user.delete({ where: { id: existing.id } });

  const user = await prisma.user.create({
    data: {
      id: crypto.randomUUID(),
      name: "Marina Costa",
      email: DEMO_EMAIL,
      emailVerified: true,
      createdAt: monthDay(-6, 1),
      accounts: {
        create: {
          id: crypto.randomUUID(),
          accountId: crypto.randomUUID(),
          providerId: "credential",
          password: await hashPassword(DEMO_PASSWORD),
        },
      },
    },
  });
  const userId = user.id;

  await prisma.category.createMany({ data: DEFAULT_CATEGORIES.map((category) => ({ ...category, userId })) });
  const extra = [
    { name: "Mercado", kind: "DESPESA" as const, hue: 45 },
    { name: "Assinaturas", kind: "DESPESA" as const, hue: 300 },
    { name: "Educação", kind: "DESPESA" as const, hue: 190 },
    { name: "Freelance", kind: "RECEITA" as const, hue: 140 },
  ];
  await prisma.category.createMany({ data: extra.map((category) => ({ ...category, userId })) });
  const categories = Object.fromEntries(
    (await prisma.category.findMany({ where: { userId } })).map((category) => [category.name, category.id]),
  );

  const nubank = await prisma.bankAccount.create({
    data: { userId, name: "Conta principal", bank: "Nubank", type: "DIGITAL", hue: 285, last4: "4821" },
  });
  const itau = await prisma.bankAccount.create({
    data: { userId, name: "Salário", bank: "Itaú", type: "CORRENTE", hue: 25, last4: "0937" },
  });
  const inter = await prisma.bankAccount.create({
    data: { userId, name: "Reserva", bank: "Inter", type: "POUPANCA", hue: 35, last4: "1150" },
  });

  type Entry = {
    accountId: string;
    description: string;
    amount: number;
    date: Date;
    category?: string;
    kind?: "ENTRADA" | "SAIDA" | "MOVIMENTACAO";
    tag?: "trip" | "home";
  };
  const draft: Entry[] = [];
  const opening: Record<string, number> = { [nubank.id]: 1800, [itau.id]: 900, [inter.id]: 4000 };
  const baseYear = today.getFullYear() - 1;

  for (let month = 0; month < 12; month++) {
    const at = (day: number) => utc(baseYear, month, day);
    draft.push({
      accountId: itau.id,
      description: "Salário Estúdio Norte",
      amount: 7200,
      date: at(5),
      category: "Receita",
    });
    draft.push({
      accountId: itau.id,
      description: "Transferência para Nubank",
      amount: -4800,
      date: at(5),
      kind: "MOVIMENTACAO",
    });
    draft.push({
      accountId: nubank.id,
      description: "Transferência do Itaú",
      amount: 4800,
      date: at(5),
      kind: "MOVIMENTACAO",
    });
    draft.push({
      accountId: itau.id,
      description: "Transferência para reserva",
      amount: -400,
      date: at(6),
      kind: "MOVIMENTACAO",
    });
    draft.push({
      accountId: inter.id,
      description: "Transferência do Itaú",
      amount: 400,
      date: at(6),
      kind: "MOVIMENTACAO",
    });
    draft.push({
      accountId: itau.id,
      description: "Aplicação Tesouro Direto",
      amount: -2000,
      date: at(7),
      kind: "MOVIMENTACAO",
    });
    draft.push({
      accountId: inter.id,
      description: "Rendimento poupança",
      amount: between(18, 32),
      date: at(28),
      category: "Receita",
    });
    draft.push({ accountId: nubank.id, description: "Aluguel", amount: -2000, date: at(8), category: "Moradia" });
    draft.push({ accountId: nubank.id, description: "Condomínio", amount: -450, date: at(9), category: "Moradia" });
    draft.push({
      accountId: nubank.id,
      description: "Conta de luz",
      amount: -between(130, 210),
      date: at(12),
      category: "Moradia",
    });
    draft.push({
      accountId: nubank.id,
      description: "Internet fibra",
      amount: -109.9,
      date: at(12),
      category: "Moradia",
    });
    draft.push({
      accountId: nubank.id,
      description: "Unimed plano de saúde",
      amount: -489,
      date: at(10),
      category: "Saúde",
    });
    for (const day of [3, 17]) {
      draft.push({
        accountId: nubank.id,
        description: pick(["Pão de Açúcar", "Carrefour", "Feira", "Hortifruti"]),
        amount: -between(120, 260),
        date: at(day),
        category: "Mercado",
      });
    }
    if (month % 3 === 1) {
      draft.push({
        accountId: nubank.id,
        description: "Clínica Sorriso Odontologia",
        amount: -350,
        date: at(14),
        category: "Saúde",
      });
    }
    if (month === 3 || month === 9) {
      draft.push({
        accountId: nubank.id,
        description: "Dr. Paulo Mendes Dermatologia",
        amount: -420,
        date: at(22),
        category: "Saúde",
      });
    }
    if (month >= 1) {
      draft.push({
        accountId: nubank.id,
        description: "Pós-graduação FGV",
        amount: -890,
        date: at(10),
        category: "Educação",
      });
    }
    if (month % 4 === 2) {
      draft.push({
        accountId: nubank.id,
        description: "Projeto freelance Agência Pixel",
        amount: 2400,
        date: at(18),
        category: "Freelance",
      });
    }
  }
  draft.push({
    accountId: itau.id,
    description: "13º salário Estúdio Norte",
    amount: 6100,
    date: utc(baseYear, 11, 19),
    category: "Receita",
  });
  draft.push({
    accountId: itau.id,
    description: "Transferência para reserva",
    amount: -3000,
    date: utc(baseYear, 11, 20),
    kind: "MOVIMENTACAO",
  });
  draft.push({
    accountId: inter.id,
    description: "Transferência do Itaú",
    amount: 3000,
    date: utc(baseYear, 11, 20),
    kind: "MOVIMENTACAO",
  });

  for (let offset = -5; offset <= 0; offset++) {
    const salary = monthDay(offset, 5);
    if (notFuture(salary)) {
      draft.push({ accountId: itau.id, description: "Salário", amount: 7850, date: salary, category: "Receita" });
      draft.push({
        accountId: itau.id,
        description: "Transferência para Nubank",
        amount: -5200,
        date: salary,
        kind: "MOVIMENTACAO",
      });
      draft.push({
        accountId: nubank.id,
        description: "Transferência do Itaú",
        amount: 5200,
        date: salary,
        kind: "MOVIMENTACAO",
      });
    }
    const rent = monthDay(offset, 8);
    if (notFuture(rent)) {
      draft.push({ accountId: nubank.id, description: "Aluguel", amount: -2100, date: rent, category: "Moradia" });
      draft.push({
        accountId: nubank.id,
        description: "Condomínio",
        amount: -480,
        date: monthDay(offset, 9),
        category: "Moradia",
      });
    }
    const bills = monthDay(offset, 12);
    if (notFuture(bills)) {
      draft.push({
        accountId: nubank.id,
        description: "Conta de luz",
        amount: -between(140, 230),
        date: bills,
        category: "Moradia",
      });
      draft.push({
        accountId: nubank.id,
        description: "Internet fibra",
        amount: -119.9,
        date: bills,
        category: "Moradia",
      });
    }
    for (let week = 0; week < 4; week++) {
      const date = monthDay(offset, 3 + week * 7);
      if (!notFuture(date)) continue;
      draft.push({
        accountId: nubank.id,
        description: pick(["Pão de Açúcar", "Carrefour", "Feira", "Hortifruti"]),
        amount: -between(90, 320),
        date,
        category: "Mercado",
      });
      draft.push({
        accountId: nubank.id,
        description: pick(["Uber", "99", "Metrô", "Posto Shell"]),
        amount: -between(18, 140),
        date: monthDay(offset, 4 + week * 7),
        category: "Transporte",
      });
      draft.push({
        accountId: nubank.id,
        description: pick(["iFood", "Padaria", "Restaurante japonês", "Café"]),
        amount: -between(25, 110),
        date: monthDay(offset, 6 + week * 7),
        category: "Alimentação",
      });
    }
    const leisure = monthDay(offset, 20);
    if (notFuture(leisure)) {
      draft.push({
        accountId: nubank.id,
        description: pick(["Cinema", "Show", "Bar com amigos", "Ingresso teatro"]),
        amount: -between(80, 260),
        date: leisure,
        category: "Lazer",
      });
      draft.push({
        accountId: nubank.id,
        description: "Farmácia",
        amount: -between(40, 150),
        date: monthDay(offset, 16),
        category: "Saúde",
      });
      draft.push({
        accountId: nubank.id,
        description: "Curso de inglês",
        amount: -390,
        date: monthDay(offset, 15),
        category: "Educação",
      });
    }
    if (offset % 2 === 0) {
      const gig = monthDay(offset, 18);
      if (notFuture(gig))
        draft.push({
          accountId: nubank.id,
          description: "Projeto freelance",
          amount: between(1200, 2600),
          date: gig,
          category: "Freelance",
        });
    }
    const reserve = monthDay(offset, 6);
    if (notFuture(reserve)) {
      draft.push({
        accountId: itau.id,
        description: "Transferência para reserva",
        amount: -800,
        date: reserve,
        kind: "MOVIMENTACAO",
      });
      draft.push({
        accountId: inter.id,
        description: "Transferência do Itaú",
        amount: 800,
        date: reserve,
        kind: "MOVIMENTACAO",
      });
    }
  }

  const thisYear = today.getFullYear();
  const recentStart = monthDay(-5, 1);
  const filledMonths = recentStart.getUTCFullYear() === thisYear ? recentStart.getUTCMonth() : 0;
  for (let month = 0; month < filledMonths; month++) {
    const at = (day: number) => utc(thisYear, month, day);
    draft.push({ accountId: itau.id, description: "Salário", amount: 7850, date: at(5), category: "Receita" });
    draft.push({
      accountId: itau.id,
      description: "Transferência para Nubank",
      amount: -5200,
      date: at(5),
      kind: "MOVIMENTACAO",
    });
    draft.push({
      accountId: nubank.id,
      description: "Transferência do Itaú",
      amount: 5200,
      date: at(5),
      kind: "MOVIMENTACAO",
    });
    draft.push({
      accountId: itau.id,
      description: "Transferência para reserva",
      amount: -800,
      date: at(6),
      kind: "MOVIMENTACAO",
    });
    draft.push({
      accountId: inter.id,
      description: "Transferência do Itaú",
      amount: 800,
      date: at(6),
      kind: "MOVIMENTACAO",
    });
    draft.push({ accountId: nubank.id, description: "Aluguel", amount: -2100, date: at(8), category: "Moradia" });
    draft.push({ accountId: nubank.id, description: "Condomínio", amount: -480, date: at(9), category: "Moradia" });
    draft.push({
      accountId: nubank.id,
      description: "Conta de luz",
      amount: -between(140, 260),
      date: at(12),
      category: "Moradia",
    });
    draft.push({
      accountId: nubank.id,
      description: "Internet fibra",
      amount: -119.9,
      date: at(12),
      category: "Moradia",
    });
    for (const day of [3, 17]) {
      draft.push({
        accountId: nubank.id,
        description: pick(["Pão de Açúcar", "Carrefour", "Feira", "Hortifruti"]),
        amount: -between(140, 340),
        date: at(day),
        category: "Mercado",
      });
    }
    for (const day of [4, 11, 18, 25]) {
      draft.push({
        accountId: nubank.id,
        description: pick(["Uber", "99", "Metrô", "Posto Shell"]),
        amount: -between(18, 140),
        date: at(day),
        category: "Transporte",
      });
    }
    for (const day of [6, 13, 27]) {
      draft.push({
        accountId: nubank.id,
        description: pick(["iFood", "Padaria", "Restaurante japonês", "Café"]),
        amount: -between(25, 110),
        date: at(day),
        category: "Alimentação",
      });
    }
    draft.push({
      accountId: nubank.id,
      description: pick(["Cinema", "Show", "Bar com amigos", "Ingresso teatro"]),
      amount: -between(80, 260),
      date: at(20),
      category: "Lazer",
    });
    draft.push({
      accountId: nubank.id,
      description: "Farmácia",
      amount: -between(40, 150),
      date: at(16),
      category: "Saúde",
    });
    draft.push({
      accountId: nubank.id,
      description: "Curso de inglês",
      amount: -390,
      date: at(15),
      category: "Educação",
    });
    if (month % 2 === 1) {
      draft.push({
        accountId: nubank.id,
        description: "Projeto freelance",
        amount: between(1200, 2600),
        date: at(18),
        category: "Freelance",
      });
    }
  }
  if (filledMonths > 4) {
    draft.push({
      accountId: nubank.id,
      description: "Passagens aéreas Lisboa",
      amount: -3480,
      date: utc(thisYear, 4, 14),
      category: "Lazer",
    });
  }
  for (let month = 0; month <= today.getMonth(); month++) {
    const date = utc(thisYear, month, 10);
    if (!notFuture(date)) continue;
    draft.push({
      accountId: nubank.id,
      description: "Academia Smart Fit",
      amount: -139.9,
      date,
      category: "Assinaturas",
    });
  }

  const tagged: [string, string, number, number, "trip" | "home"][] = [
    ["Jantar no centro histórico", "Alimentação", 212.4, 19, "trip"],
    ["Passeio de escuna em Paraty", "Lazer", 180, 18, "trip"],
    ["Gasolina viagem Paraty", "Transporte", 265, 21, "trip"],
    ["Pedágio Rio-Santos", "Transporte", 38.6, 17, "trip"],
    ["Tinta e material de pintura", "Moradia", 742.9, 40, "home"],
    ["Pintor da sala", "Moradia", 1200, 33, "home"],
  ];
  for (const [description, category, amount, ago, tag] of tagged) {
    draft.push({ accountId: nubank.id, description, amount: -amount, date: daysAgo(ago), category, tag });
  }

  const uncategorized: [string, number, number][] = [
    ["PAG*PADARIAREAL", -18.9, 1],
    ["UBER *TRIP HELP.UBER.COM", -32.4, 2],
    ["SMARTFIT MENSALIDADE", -119.9, 4],
    ["DROGASIL 0423", -56.7, 6],
    ["PIX RECEBIDO REEMBOLSO", 120, 8],
  ];
  for (const [description, amount, ago] of uncategorized) {
    draft.push({ accountId: nubank.id, description, amount, date: daysAgo(ago) });
  }

  const balances = { ...opening };
  const entries = draft.filter((entry) => notFuture(entry.date));
  for (const entry of entries) balances[entry.accountId] = (balances[entry.accountId] ?? 0) + entry.amount;

  const tags = {
    trip: await prisma.tag.create({
      data: { userId, name: "viagem-paraty", normalizedName: "viagem-paraty", hue: 200 },
    }),
    home: await prisma.tag.create({ data: { userId, name: "reforma", normalizedName: "reforma", hue: 28 } }),
  };
  const transactionData = (entry: Entry) => ({
    userId,
    accountId: entry.accountId,
    description: entry.description,
    amount: Math.round(entry.amount * 100) / 100,
    date: entry.date,
    categoryId: entry.category ? categories[entry.category] : null,
    kind: entry.kind ?? (entry.amount >= 0 ? ("ENTRADA" as const) : ("SAIDA" as const)),
  });
  for (const entry of entries.filter((item) => item.tag)) {
    await prisma.transaction.create({
      data: { ...transactionData(entry), tags: { connect: { id: tags[entry.tag!].id } } },
    });
  }
  await prisma.transaction.createMany({
    data: entries.filter((entry) => !entry.tag).map(transactionData),
  });
  const roxinho = await prisma.creditCard.create({
    data: {
      userId,
      name: "Nubank Ultravioleta",
      brand: "Mastercard",
      last4: "7710",
      creditLimit: 12000,
      closingDay: 3,
      dueDay: 10,
      hue: 285,
    },
  });
  const black = await prisma.creditCard.create({
    data: {
      userId,
      name: "Itaú Click",
      brand: "Visa",
      last4: "5532",
      creditLimit: 6000,
      closingDay: 25,
      dueDay: 5,
      hue: 25,
    },
  });
  const cardItems = [
    ["Amazon", "Outros", 189.9],
    ["Zara", "Outros", 349.0],
    ["Restaurante Coco Bambu", "Alimentação", 236.5],
    ["Posto Ipiranga", "Transporte", 210.0],
    ["Drogasil", "Saúde", 87.4],
    ["Livraria Cultura", "Educação", 124.9],
    ["Airbnb Paraty", "Lazer", 980.0],
    ["Mercado Livre", "Outros", 159.0],
  ] as const;
  await prisma.cardExpense.createMany({
    data: cardItems.map(([description, category, amount], index) => ({
      userId,
      cardId: index % 3 === 0 ? black.id : roxinho.id,
      categoryId: categories[category],
      description,
      amount,
      date: daysAgo(2 + index * 3),
    })),
  });
  const uncategorizedCard: [string, number, number][] = [
    ["SHELL SELECT 2231", 89, 1],
    ["KALUNGA COM", 64.5, 3],
  ];
  await prisma.cardExpense.createMany({
    data: uncategorizedCard.map(([description, amount, ago]) => ({
      userId,
      cardId: roxinho.id,
      description,
      amount,
      date: daysAgo(ago),
    })),
  });
  const tripCard = await prisma.cardExpense.findFirstOrThrow({ where: { userId, description: "Airbnb Paraty" } });
  await prisma.cardExpense.update({
    where: { id: tripCard.id },
    data: { notes: "Fim de semana em Paraty, 3 diárias. Dividido com a Marina." },
  });
  await prisma.tag.update({ where: { id: tags.trip.id }, data: { cardExpenses: { connect: { id: tripCard.id } } } });
  await prisma.cardExpense.create({
    data: {
      userId,
      cardId: roxinho.id,
      categoryId: categories["Moradia"],
      description: "Luminária Tok&Stok",
      amount: 389.9,
      date: daysAgo(30),
      tags: { connect: { id: tags.home.id } },
    },
  });

  const monthWhere = { userId, date: { gte: monthDay(0, 1), lt: monthDay(1, 1) } };
  const [monthTransactions, monthCard] = await Promise.all([
    prisma.transaction.groupBy({ by: ["categoryId"], where: { ...monthWhere, kind: "SAIDA" }, _sum: { amount: true } }),
    prisma.cardExpense.groupBy({ by: ["categoryId"], where: monthWhere, _sum: { amount: true } }),
  ]);
  const monthSpent = (name: string) =>
    -(monthTransactions.find((row) => row.categoryId === categories[name])?._sum.amount?.toNumber() ?? 0) +
    (monthCard.find((row) => row.categoryId === categories[name])?._sum.amount?.toNumber() ?? 0);
  const budgetPlan: [string, (spent: number) => number, number][] = [
    ["Mercado", (spent) => Math.ceil(spent / 0.86 / 10) * 10, 1200],
    ["Alimentação", (spent) => Math.floor((spent * 0.88) / 10) * 10, 450],
    ["Transporte", (spent) => Math.max(Math.ceil((spent * 2) / 50) * 50, 600), 600],
    ["Lazer", (spent) => Math.max(Math.ceil((spent * 2.5) / 50) * 50, 500), 500],
  ];
  await prisma.budget.createMany({
    data: budgetPlan.map(([name, limitFor, fallback]) => {
      const spent = monthSpent(name);
      return { userId, categoryId: categories[name], limit: spent >= 100 ? limitFor(spent) : fallback };
    }),
  });

  const holdings = [
    { name: "Tesouro Selic 2029", assetClass: "RENDA_FIXA" as const, invested: 18000, currentValue: 19840.32 },
    { name: "CDB Inter 110% CDI", assetClass: "RENDA_FIXA" as const, invested: 9000, currentValue: 9712.15 },
    { name: "IVVB11", assetClass: "RENDA_VARIAVEL" as const, invested: 6500, currentValue: 7425.8 },
    { name: "HGLG11", assetClass: "FIIS" as const, invested: 4200, currentValue: 4081.6 },
    { name: "Bitcoin", assetClass: "CRIPTO" as const, invested: 2000, currentValue: 2634.9 },
  ];
  const since: Record<string, Date> = {
    "Tesouro Selic 2029": utc(baseYear - 1, 9, 1),
    IVVB11: utc(baseYear, 2, 1),
    HGLG11: utc(baseYear, 5, 1),
  };
  for (const holding of holdings) {
    const start = since[holding.name];
    const recent = [-5, -4, -3, -2, -1, 0].map((offset, index) => ({
      date: monthDay(offset, 1),
      value: Math.round((holding.invested + ((holding.currentValue - holding.invested) * (index + 1)) / 6) * 100) / 100,
    }));
    const history = start
      ? [utc(baseYear - 1, 11, 1), utc(baseYear, 2, 1), utc(baseYear, 5, 1), utc(baseYear, 8, 1), utc(baseYear, 11, 1)]
          .filter((date) => date.getTime() >= start.getTime() && date.getTime() < recent[0].date.getTime())
          .map((date) => ({
            date,
            value: Math.round(holding.invested * (0.5 + (date.getTime() - start.getTime()) / 1.1e11) * 100) / 100,
          }))
      : [];
    await prisma.holding.create({
      data: {
        userId,
        ...holding,
        createdAt: start ?? monthDay(-6, 2),
        valuations: { create: [...history, ...recent] },
      },
    });
  }

  const trip = await prisma.goal.create({
    data: { userId, name: "Viagem para o Japão", target: 25000, current: 0, monthly: 1200 },
  });
  await prisma.goal.create({ data: { userId, name: "Trocar de notebook", target: 9000, current: 5400, monthly: 600 } });
  await prisma.goal.create({
    data: { userId, name: "Curso de fotografia", target: 2400, current: 2400, monthly: 400 },
  });
  await prisma.cofrinho.create({
    data: {
      userId,
      name: "Japão 2027",
      target: 25000,
      icon: "plane",
      hue: 350,
      balance: 11350,
      goalId: trip.id,
      movements: { create: [{ amount: 11350, date: monthDay(-4, 10), kind: "GUARDAR" }] },
    },
  });
  await prisma.cofrinho.create({
    data: {
      userId,
      name: "Reserva de emergência",
      target: 30000,
      rule: "reserva",
      icon: "coin",
      hue: 158,
      balance: 24600,
      movements: {
        create: [
          { amount: 15000, date: utc(baseYear, 2, 10), kind: "GUARDAR" },
          { amount: 9600, date: monthDay(-5, 3), kind: "GUARDAR" },
        ],
      },
    },
  });

  await prisma.debt.createMany({
    data: [
      {
        userId,
        kind: "A_RECEBER",
        counterpart: "Lucas",
        description: "Show do Coldplay",
        amount: 450,
        dueDate: daysAgo(-12),
      },
      {
        userId,
        kind: "A_PAGAR",
        counterpart: "Ana (irmã)",
        description: "Presente da mãe",
        amount: 180,
        dueDate: daysAgo(-5),
      },
      {
        userId,
        kind: "A_PAGAR",
        counterpart: "Tio Roberto",
        description: "Entrada do carro",
        amount: 6000,
        createdAt: utc(baseYear, 3, 15),
        settledAt: monthDay(-3, 10),
      },
      {
        userId,
        kind: "A_RECEBER",
        counterpart: "Bruno",
        description: "Empréstimo para a mudança",
        amount: 1500,
        createdAt: utc(baseYear, 7, 20),
        settledAt: monthDay(-2, 5),
      },
    ],
  });

  const subs = [
    { name: "Netflix", plan: "Padrão", amount: 44.9, billingDay: 14, cardId: roxinho.id },
    { name: "Spotify", plan: "Família", amount: 34.9, billingDay: 21, cardId: roxinho.id },
    { name: "iCloud+", plan: "200 GB", amount: 14.9, billingDay: 2, cardId: black.id },
    { name: "Academia Smart Fit", plan: "Black", amount: 139.9, billingDay: 10, accountId: nubank.id },
    { name: "ChatGPT Plus", plan: null, amount: 109.9, billingDay: 27, cardId: black.id },
  ];
  for (const sub of subs) {
    const next = notFuture(monthDay(0, sub.billingDay)) ? monthDay(1, sub.billingDay) : monthDay(0, sub.billingDay);
    const subscription = await prisma.subscription.create({
      data: { userId, categoryId: categories["Assinaturas"], nextChargeDate: next, ...sub },
    });
    for (let month = 0; month <= today.getMonth(); month++) {
      const dueDate = utc(thisYear, month, sub.billingDay);
      if (!notFuture(dueDate)) continue;
      if (sub.cardId) {
        const paid = utc(thisYear, month + 1, 10);
        const expense = await prisma.cardExpense.create({
          data: {
            userId,
            cardId: sub.cardId,
            categoryId: categories["Assinaturas"],
            description: sub.name,
            amount: sub.amount,
            date: dueDate,
            paidAt: notFuture(paid) ? paid : null,
          },
        });
        await prisma.subscriptionCharge.create({
          data: { userId, subscriptionId: subscription.id, dueDate, amount: sub.amount, cardExpenseId: expense.id },
        });
      } else {
        const charge = await prisma.transaction.findFirst({
          where: { userId, description: sub.name, date: utc(thisYear, month, 10) },
          select: { id: true },
        });
        await prisma.subscriptionCharge.create({
          data: {
            userId,
            subscriptionId: subscription.id,
            dueDate,
            amount: sub.amount,
            transactionId: charge?.id ?? null,
          },
        });
      }
    }
  }

  const tomorrow = daysAgo(-1);
  const overdueDay = daysAgo(4);
  const cleanerDay = daysAgo(-2);
  const freelanceDay = daysAgo(-5);
  const recurring = [
    { description: "Salário", amount: 7850, kind: "ENTRADA", account: itau, category: "Receita", day: 5, mode: "AUTO" },
    { description: "Aluguel", amount: 2100, kind: "SAIDA", account: nubank, category: "Moradia", day: 8 },
    {
      description: "Condomínio",
      amount: 480,
      kind: "SAIDA",
      account: nubank,
      category: "Moradia",
      day: 9,
      mode: "AUTO",
    },
    { description: "Conta de luz", amount: 185, kind: "SAIDA", account: nubank, category: "Moradia", day: 12 },
    {
      description: "Internet fibra",
      amount: 119.9,
      kind: "SAIDA",
      account: nubank,
      category: "Moradia",
      day: 12,
      mode: "AUTO",
    },
    {
      description: "Conta de água",
      amount: 96.4,
      kind: "SAIDA",
      account: nubank,
      category: "Moradia",
      day: overdueDay.getUTCDate(),
      start: overdueDay,
    },
    {
      description: "Diarista",
      amount: 180,
      kind: "SAIDA",
      account: nubank,
      category: "Moradia",
      frequency: "WEEK",
      day: cleanerDay.getUTCDay(),
      start: daysAgo(0),
    },
    {
      description: "Reserva mensal",
      amount: 500,
      kind: "MOVIMENTACAO",
      account: itau,
      to: nubank,
      category: "Receita",
      day: 6,
    },
    {
      description: "Freelance Estúdio Norte",
      amount: 1800,
      kind: "ENTRADA",
      account: itau,
      category: "Freelance",
      day: freelanceDay.getUTCDate(),
      start: freelanceDay,
      maxOccurrences: 6,
    },
  ] as const;
  for (const item of recurring) {
    await prisma.recurringEntry.create({
      data: {
        userId,
        description: item.description,
        amount: item.amount,
        kind: item.kind,
        accountId: item.account.id,
        toAccountId: "to" in item ? item.to.id : null,
        categoryId: item.kind === "MOVIMENTACAO" ? null : categories[item.category],
        frequency: "frequency" in item ? item.frequency : "MONTH",
        anchorDay: item.day,
        startDate: "start" in item ? item.start : tomorrow,
        maxOccurrences: "maxOccurrences" in item ? item.maxOccurrences : null,
        mode: "mode" in item ? item.mode : "CONFIRM",
      },
    });
  }

  for (const [id, balance] of Object.entries(balances)) {
    await prisma.bankAccount.update({ where: { id }, data: { balance: Math.round(balance * 100) / 100 } });
  }

  const linked = await backfillMerchants(prisma, userId);
  await prisma.taxSettings.create({
    data: {
      userId,
      healthCategoryIds: [categories["Saúde"]],
      educationCategoryIds: [categories["Educação"]],
      providerTaxIds: {
        "d:clinica sorriso odontologia": "33445566000186",
        "d:pos-graduacao fgv": "77889900000166",
        "d:unimed plano de saude": "51234098000182",
      },
    },
  });
  console.log(`Demo user ready: ${DEMO_EMAIL} (${entries.length} transactions, ${linked} linked to companies)`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
