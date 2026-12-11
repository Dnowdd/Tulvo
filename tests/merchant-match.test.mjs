import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

async function load(path) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
}

const { guessMerchant, phoneticKey, searchMerchantRank, editDistance } = await load("../lib/merchants/match.ts");
const catalog = JSON.parse(readFileSync(new URL("../scripts/merchant-catalog.json", import.meta.url), "utf8")).map(
  ([id, name, , aliases]) => ({ id, name, aliases }),
);
const guess = (text) => guessMerchant(text, catalog)?.id ?? null;

test("spelling and phonetic variants of a brand share a key", () => {
  for (const v of ["spotify", "SpoTifY", "spotyfi", "espotifi", "Spotfy"]) {
    assert.equal(guess(v), "spotify", v);
  }
  assert.equal(phoneticKey("espotifi"), phoneticKey("spotify"));
  assert.equal(editDistance("spotfy", "spotify"), 1);
  assert.equal(editDistance("sptoify", "spotify"), 1);
});

test("recognizes merchants inside bank statement descriptions", () => {
  assert.equal(guess("PAG*SPOTIFY P1234"), "spotify");
  assert.equal(guess("NETFLIX.COM"), "netflix");
  assert.equal(guess("IFOOD *IFD BR"), "ifood");
  assert.equal(guess("UBER *TRIP HELP.UBER.COM"), "uber");
  assert.equal(guess("Uber Eats pedido"), "ubereats");
  assert.equal(guess("MERCADOLIVRE*VENDEDOR"), "mercadolivre");
  assert.equal(guess("Compra Mercado Livre"), "mercadolivre");
  assert.equal(guess("Droga Raia 123"), "drogaraia");
  assert.equal(guess("Amazon Prime Video"), "primevideo");
  assert.equal(guess("APPLE.COM/BILL"), "apple");
  assert.equal(guess("Mc Donalds Paulista"), "mcdonalds");
  assert.equal(guess("netiflix"), "netflix");
  assert.equal(guess("Burguer King"), "burgerking");
  assert.equal(guess("Lanche Mc'Donalds"), "mcdonalds");
  assert.equal(guess("Pix enviado · Tim S A"), "tim");
  assert.equal(guess("Conta Gamepass"), "microsoft");
  assert.equal(guess("(Uber do brasil tecnologia)"), "uber");
});

test("does not invent matches for generic text", () => {
  assert.equal(guess("Aluguel"), null);
  assert.equal(guess("Pagamento extra do mês"), null);
  assert.equal(guess("Transferência para reserva"), null);
  assert.equal(guess("Compra R$ 99"), null);
  assert.equal(guess("Condomínio"), null);
  assert.equal(guess("Uberlândia hotel"), null);
  assert.equal(guess(""), null);
  assert.equal(guess("Pagamento da fatura"), null);
  assert.equal(guess("Abastecer carro"), null);
  assert.equal(guess("Pedágio Americana"), null);
  assert.equal(guess("Caldo de cana e Pastel - Garapão"), null);
  assert.equal(guess("(r m e lima food)"), null);
  assert.equal(guess("Internet fibra"), null);
  assert.equal(guess("(Oliveira stein ltda)"), null);
  assert.equal(guess("(Kaizen gaming brasil ltda)"), null);
  assert.equal(guess("Estacionamento Hopi-hari"), null);
  assert.equal(guess("Pix enviado · Clinica Saude Brasil Medi"), null);
});

test("search ranks prefixes, aliases and typos", () => {
  const spotify = catalog.find((c) => c.id === "spotify");
  const wellhub = catalog.find((c) => c.id === "wellhub");
  assert.equal(searchMerchantRank("spo", spotify), 0.95);
  assert.ok(searchMerchantRank("gympass", wellhub) >= 0.9);
  assert.ok(searchMerchantRank("espoti", spotify) > 0);
  assert.equal(searchMerchantRank("zzz", spotify), 0);
});
