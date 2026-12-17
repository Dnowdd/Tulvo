import assert from "node:assert/strict";
import { test } from "node:test";
import { createFakeDb, loadWithStubs } from "./fixtures/fake-prisma.mjs";

const math = await loadWithStubs("../../lib/tax-math.ts", {});
const exporter = await loadWithStubs("../../lib/tax-export.ts", {});
const account = await loadWithStubs("../../lib/account-export.ts", {});

const day = (iso) => new Date(`${iso}T00:00:00.000Z`);

test("year boundaries are UTC calendar years", () => {
  assert.equal(math.yearStart(2025).toISOString(), "2025-01-01T00:00:00.000Z");
  assert.equal(math.yearCutoff(2025).toISOString(), "2026-01-01T00:00:00.000Z");
  assert.equal(math.inYear(day("2025-12-31"), 2025), true);
  assert.equal(math.inYear(day("2026-01-01"), 2025), false);
  assert.equal(math.inYear(day("2025-01-01"), 2025), true);
  assert.equal(math.inYear(day("2024-12-31"), 2025), false);
});

test("offers years from the first record up to the current year, defaulting to the last closed one", () => {
  const today = day("2026-12-17");
  assert.deepEqual(math.availableTaxYears(day("2023-05-02"), today), [2026, 2025, 2024, 2023]);
  assert.deepEqual(math.availableTaxYears(null, today), [2026, 2025]);
  assert.deepEqual(math.availableTaxYears(day("2026-10-01"), today), [2026, 2025]);
  const years = [2026, 2025, 2024];
  assert.equal(math.parseTaxYear(undefined, years, today), 2025);
  assert.equal(math.parseTaxYear("2024", years, today), 2024);
  assert.equal(math.parseTaxYear("1999", years, today), 2025);
  assert.equal(math.parseTaxYear("2024.5", years, today), 2025);
  assert.equal(math.parseTaxYear("abc", years, today), 2025);
});

test("balance on Dec 31 is the current balance minus everything dated after it", () => {
  const movements = [
    { date: day("2025-12-31"), amount: 100 },
    { date: day("2026-01-01"), amount: 250.1 },
    { date: day("2026-03-10"), amount: -80.05 },
    { date: day("2027-01-02"), amount: 10 },
  ];
  assert.equal(math.balanceAt(1000, movements, math.yearCutoff(2025)), 819.95);
  assert.equal(math.balanceAt(1000, movements, math.yearCutoff(2024)), 719.95);
  assert.equal(math.balanceAt(1000, movements, math.yearCutoff(2026)), 990);
  assert.equal(math.balanceAt(0.3, [{ date: day("2026-02-01"), amount: 0.1 }], math.yearCutoff(2025)), 0.2);
});

test("savings box withdrawals count as negative movements", () => {
  assert.equal(math.cofrinhoDelta("RESGATAR", 50), -50);
  assert.equal(math.cofrinhoDelta("GUARDAR", 50), 50);
  assert.equal(math.cofrinhoDelta("RENDIMENTO", 3.2), 3.2);
});

test("investment value is the last valuation before the cutoff", () => {
  const valuations = [
    { date: day("2025-06-01"), amount: 100 },
    { date: day("2025-12-01"), amount: 120.456 },
    { date: day("2026-01-01"), amount: 130 },
  ];
  assert.equal(math.valueAt(valuations, math.yearCutoff(2025)), 120.46);
  assert.equal(math.valueAt(valuations, math.yearCutoff(2024)), null);
  assert.equal(math.valueAt([...valuations].reverse(), math.yearCutoff(2026)), 130);
});

test("a debt is open on Dec 31 when created before and settled after it", () => {
  const cutoff = math.yearCutoff(2025);
  assert.equal(math.openAt(day("2025-04-01"), null, cutoff), true);
  assert.equal(math.openAt(day("2025-04-01"), day("2026-02-01"), cutoff), true);
  assert.equal(math.openAt(day("2025-04-01"), day("2025-12-31"), cutoff), false);
  assert.equal(math.openAt(day("2026-01-01"), null, cutoff), false);
});

test("classifies income as salary, yield or other", () => {
  assert.equal(math.classifyIncome("Salário Estúdio Norte", "Receita"), "salary");
  assert.equal(math.classifyIncome("Crédito", "Salary"), "salary");
  assert.equal(math.classifyIncome("PAGAMENTO FOLHA", null), "salary");
  assert.equal(math.classifyIncome("Rendimento poupança", "Receita"), "yield");
  assert.equal(math.classifyIncome("Dividendos ITSA4", null), "yield");
  assert.equal(math.classifyIncome("Projeto freelance", "Freelance"), "other");
  assert.equal(math.classifyIncome("Pix recebido", null), "other");
});

test("groups income by payer and category, salary first", () => {
  const groups = math.groupIncome([
    { description: "Projeto freelance", amount: 1200, merchantId: null, merchantName: null, categoryName: "Freelance" },
    {
      description: "projeto  FREELANCE",
      amount: 800.5,
      merchantId: null,
      merchantName: null,
      categoryName: "Freelance",
    },
    { description: "Salário", amount: 7000, merchantId: "m1", merchantName: "Estúdio Norte", categoryName: "Receita" },
    { description: "Salário", amount: 7000, merchantId: "m1", merchantName: "Estúdio Norte", categoryName: "Receita" },
    { description: "Rendimento poupança", amount: 12.3, merchantId: null, merchantName: null, categoryName: null },
  ]);
  assert.deepEqual(
    groups.map((group) => [group.payer, group.kind, group.total, group.count]),
    [
      ["Estúdio Norte", "salary", 14000, 2],
      ["Projeto freelance", "other", 2000.5, 2],
      ["Rendimento poupança", "yield", 12.3, 1],
    ],
  );
});

test("suggests health and education categories by name, and saved choices win", () => {
  const categories = [
    { id: "c1", name: "Saúde" },
    { id: "c2", name: "Educação" },
    { id: "c3", name: "Mercado" },
    { id: "c4", name: "Plano odontológico" },
  ];
  assert.deepEqual(math.defaultDeductibleMapping(categories), { health: ["c1", "c4"], education: ["c2"] });
  assert.deepEqual(math.resolveDeductibleMapping(null, categories), { health: ["c1", "c4"], education: ["c2"] });
  assert.deepEqual(
    math.resolveDeductibleMapping({ health: ["c3", "gone", "c3"], education: ["c3", "c2"] }, categories),
    { health: ["c3"], education: ["c2"] },
  );
  assert.deepEqual(math.resolveDeductibleMapping({ health: [], education: [] }, categories), {
    health: [],
    education: [],
  });
});

test("groups deductible spending per payee and role with the saved tax id", () => {
  const mapping = { health: ["h"], education: ["e"] };
  const groups = math.groupDeductible(
    [
      { description: "Clínica Sorriso", spent: 350, categoryId: "h", merchantId: null, merchantName: null },
      { description: "CLÍNICA  sorriso", spent: 350, categoryId: "h", merchantId: null, merchantName: null },
      { description: "Pós FGV", spent: 890, categoryId: "e", merchantId: "m9", merchantName: "FGV" },
      { description: "Mercado", spent: 90, categoryId: "x", merchantId: null, merchantName: null },
      { description: "Sem categoria", spent: 90, categoryId: null, merchantId: null, merchantName: null },
    ],
    mapping,
    { "d:clinica sorriso": "11222333000181" },
  );
  assert.deepEqual(
    groups.map((group) => [group.payee, group.role, group.total, group.count, group.taxId, group.key]),
    [
      ["FGV", "education", 890, 1, null, "m:m9"],
      ["Clínica Sorriso", "health", 700, 2, "11222333000181", "d:clinica sorriso"],
    ],
  );
});

test("validates and formats CPF and CNPJ", () => {
  assert.equal(math.isValidCnpj("11.222.333/0001-81"), true);
  assert.equal(math.isValidCnpj("11.222.333/0001-82"), false);
  assert.equal(math.isValidCnpj("00000000000000"), false);
  assert.equal(math.isValidCpf("529.982.247-25"), true);
  assert.equal(math.isValidCpf("529.982.247-24"), false);
  assert.equal(math.isValidCpf("11111111111"), false);
  assert.equal(math.normalizeTaxId(" 11.222.333/0001-81 "), "11222333000181");
  assert.equal(math.normalizeTaxId(""), "");
  assert.equal(math.normalizeTaxId("123"), null);
  assert.equal(math.formatTaxId("11222333000181"), "11.222.333/0001-81");
  assert.equal(math.formatTaxId("52998224725"), "529.982.247-25");
});

const report = {
  year: 2025,
  years: [2026, 2025],
  inProgress: false,
  previousDate: "31/12/2024",
  currentDate: "31/12/2025",
  accounts: [
    { id: "a", name: "Conta; principal", detail: "Nubank", codeKey: "checking", previous: 100, current: 250.5 },
  ],
  jars: [],
  holdings: [
    { id: "h", name: "IVVB11", detail: "RENDA_VARIAVEL", codeKey: "stocks", previous: null, current: 900, cost: 800 },
  ],
  receivables: [],
  assetTotals: { previous: 100, current: 1150.5 },
  debts: [],
  debtTotals: { previous: 0, current: 0 },
  income: [{ key: "k", payer: 'Estúdio "Norte"', category: "Receita", kind: "salary", total: 7000, count: 1 }],
  incomeTotals: { salary: 7000, other: 0, yield: 0 },
  deductible: [
    { id: "health|d:x", key: "d:x", payee: "Clínica", role: "health", total: 350, count: 1, taxId: "11222333000181" },
  ],
  deductibleTotals: { health: 350, education: 0 },
  categories: [],
  mappingSaved: false,
};

const fakeT = (key, values) => (values ? `${key}(${Object.values(values).join(",")})` : key);

test("export sections follow the IRPF form and the CSV keeps money in pt-BR format", () => {
  const sections = exporter.buildTaxSections(report, fakeT);
  assert.deepEqual(
    sections.map((section) => section.title),
    ["sections.assets", "sections.debts", "sections.income", "sections.payments"],
  );
  assert.deepEqual(sections[0].rows[0], [
    "06 / 01",
    "assetKinds.account",
    "Conta; principal",
    "Nubank",
    100,
    250.5,
    null,
  ]);
  assert.deepEqual(sections[0].rows[1].slice(0, 7), [
    "03 / 01",
    "assetKinds.holding",
    "IVVB11",
    "classes.RENDA_VARIAVEL",
    null,
    900,
    800,
  ]);
  assert.equal(sections[3].rows[0][2], "11.222.333/0001-81");
  assert.equal(sections[0].columns[4].label, "columns.situationOn(31/12/2024)");

  const csv = exporter.taxSectionsToCsv("Title", "Disclaimer", sections);
  assert.ok(csv.startsWith("\uFEFFTitle\r\nDisclaimer"));
  assert.ok(csv.includes('06 / 01;assetKinds.account;"Conta; principal";Nubank;100,00;250,50;'));
  assert.ok(csv.includes('"Estúdio ""Norte""";Receita;1;7000,00'));
  assert.ok(csv.includes("total;;;;100,00;1150,50;"));
  assert.ok(
    !csv.includes(
      "sections.debts\r\nnotes.debts\r\ncolumns.code;columns.creditor;columns.detail;columns.situationOn(31/12/2024);columns.situationOn(31/12/2025)\r\ntotal",
    ),
  );
});

test("the data export includes only the user's tax settings", async () => {
  globalThis.fakeDb = createFakeDb({
    user: [{ id: "user-a", name: "A", email: "a@x", emailVerified: true }],
    taxSettings: [
      { userId: "user-a", healthCategoryIds: ["c1"], educationCategoryIds: [], providerTaxIds: { "d:x": "1" } },
      { userId: "user-b", healthCategoryIds: ["c9"], educationCategoryIds: [], providerTaxIds: {} },
    ],
  });
  const data = await account.exportUserData("user-a");
  assert.equal(data.taxSettings.userId, "user-a");
  assert.deepEqual(data.taxSettings.healthCategoryIds, ["c1"]);
});
