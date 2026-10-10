# Roadmap — Minhas Finanças

Plano de implementação do banco de dados, em módulos ordenados por dependência.
Stack: Next.js (App Router) · Prisma 7 + PostgreSQL · better-auth.

Hoje todas as telas leem mocks de `lib/finance-data.ts`. O trabalho é, módulo a módulo,
criar os models no Prisma, expor os dados via server actions / route handlers e trocar
os mocks por dados reais — mantendo a UI que já existe.

```
1. Auth ──► 2. Categorias ──► 3. Contas ──► 4. Transações ──► 5. Cartões
                                                  │
                                                  ▼
            6. Dashboard ◄── 7. Investimentos · 8. Metas · 9. Cofrinhos
                                                  │
                                                  ▼
                              10. Relatórios · 11. Calculadoras · 12. Polimento
```

---

## 1. Módulo de Auth 🟡 (parcialmente pronto)

**Já feito:** better-auth com email/senha, models `User/Session/Account/Verification` no
schema, route handler `app/api/auth/[...all]`, tela `/login`, route group `(app)`.

**Falta:**

- [x] Proteger as rotas do grupo `(app)` (redirect para `/login` sem sessão) — `requireUser()` em `lib/session.ts`, usado no layout do grupo.
- [x] Tela de cadastro (aba registro no `/login`).
- [x] Sessão real no shell: nome/iniciais do usuário na Sidebar e TopBar + logout.
- [~] Preferências do usuário no banco (tema/accent) — fora de escopo por decisão do usuário; segue em `localStorage`.

**Telas:** `/login` — formulário email/senha no padrão visual do app; shell (Sidebar/TopBar) passa a mostrar o usuário logado.

> Todos os models dos próximos módulos levam `userId` com relação a `User`. Nada abaixo funciona sem este módulo.

---

## 2. Módulo de Categorias 🟡 (backend pronto)

Base para transações, cartões e relatórios — por isso vem antes de tudo.

- [x] Model `Category` (`id, userId, name, kind: RECEITA|DESPESA, hue`) — migration `categorias`.
- [x] Seed de categorias padrão na criação do usuário (hook `user.create.after` do better-auth em `lib/auth.ts`; defaults em `lib/categories.ts`) + backfill dos usuários existentes.
- [x] Server actions de CRUD (`lib/actions/categories.ts`: create/update/delete com validação e escopo por usuário).
- [x] Modal de gerenciamento de categorias (UI) — `CategoriesModal`, aberto pela engrenagem ao lado do filtro de categoria no Extrato (criar/editar/excluir).

**Telas:** nenhuma tela própria — alimenta os filtros do Extrato, o donut do Dashboard e os Relatórios.

---

## 3. Módulo de Contas ✅

- [x] Model `BankAccount` (`id, userId, name, bank, type: enum, last4, hue, balance Decimal(14,2), archivedAt`) — migration `contas`.
- [x] CRUD: criar, editar e arquivar (soft delete) via `lib/actions/bank-accounts.ts`; modal `AccountModal` aberto pelo header, pelo tile tracejado e pela engrenagem de cada card.
- [x] Saldo: **armazenado** na conta; a partir do módulo 4 toda transação atualiza o saldo no mesmo `$transaction`.
- [x] Sparkline e "Variação 30 dias" derivadas das transações — variação no módulo 4; sparkline de 30 dias por conta via `getBankAccountsWithSpark`.

**Tela `/contas`:** 3 stats (saldo total, reserva/poupança, variação 30d) + um card por conta com saldo, sparkline, número mascarado e ações Extrato/Transferir + tile tracejado de conectar conta.

---

## 4. Módulo de Transações (Extrato) 🟡 (núcleo pronto)

O coração do app. Depende de Contas + Categorias.

- [x] Model `Transaction` (`userId, accountId, categoryId?, description, amount Decimal assinado, date @db.Date, kind: ENTRADA|SAIDA|MOVIMENTACAO, transferGroupId?`) — migration `transacoes`.
- [x] Criar e excluir com "Lançar manual" (modal) — saldo da conta atualizado no mesmo `$transaction`; excluir reverte o saldo.
- [x] Transferência entre contas = par de lançamentos `MOVIMENTACAO` com `transferGroupId`; excluir uma ponta remove as duas.
- [x] Filtros server-side via searchParams (`?q=&categoria=&conta=&tipo=`), com busca debounced refletida na URL.
- [x] Agregados do período (entradas, saídas excl. transferências, resultado) via `aggregate` no banco.
- [x] "Variação 30 dias" real na tela de Contas.
- [x] Editar lançamento (`updateTransaction` + modo de edição no `TransactionModal`; ajusta saldos atomicamente; transferências seguem excluir+refazer).
- [x] Paginação "Carregar mais" (páginas de 50 via `loadStatementPage`; stats sempre do período completo).
- [x] Sparkline por conta derivada do histórico (30 dias).

**Tela `/extrato`:** busca + selects de categoria/conta + segmented Tudo/Entradas/Saídas, transações agrupadas por dia com total diário; 3 stats no topo refletem o filtro ativo.

---

## 5. Módulo de Cartões 🟡 (núcleo pronto)

Depende de Transações (pagar fatura gera transação na conta) e Categorias.

- [x] Model `CreditCard` (`name, brand, last4, creditLimit, closingDay, dueDay, hue, archivedAt`) — migration `cartoes`; CRUD + arquivar via `CardModal`.
- [x] Model `CardExpense` (`cardId, categoryId?, description, amount, date, paidAt`) — decidido: gastos de cartão são entidade própria, **não** entram no extrato (modelo B: a saída de caixa acontece no pagamento da fatura).
- [x] Fatura aberta = soma dos gastos com `paidAt = null`; barra de limite e stats agregadas por cartão.
- [x] "Pagar fatura": `$transaction` marca os gastos abertos como pagos + cria `SAIDA` na conta escolhida + atualiza o saldo.
- [x] "Lançar gasto" (modal com categoria) e excluir gasto aberto (gasto pago não pode ser excluído).
- [x] Histórico de faturas pagas (`InvoiceHistoryModal` + `getCardInvoices`, agrupado por pagamento, botão "Faturas" no cartão).
- [x] Gastos de cartão visíveis no Extrato (toggle "Cartão", informativos, fora das somas de caixa).

**Tela `/cartoes`:** 3 stats (fatura atual, limite disponível, % de uso) + por cartão um cartão visual com gradiente, fatura/vencimento/fechamento, barra de limite e últimos lançamentos.

---

## 6. Módulo de Dashboard / Patrimônio 🟡 (real, exceto investimentos/metas)

Agregações sobre os módulos 3–5 (e depois 7–9). Primeira entrega pode vir logo após o módulo 5 e ganhar investimentos/metas depois.

- [x] Model `NetWorthSnapshot` (`date, total, accountsTotal, investmentsTotal, cardsDebt`, único por dia) — migration `patrimonio`.
- [x] Snapshot diário gravado por upsert quando o dashboard é aberto (`recordTodaySnapshot`); patrimônio = contas − fatura aberta dos cartões (investimentos entram no módulo 7).
- [x] Queries agregadas em `lib/dashboard.ts`: resumo do mês (receitas, despesas, saldo livre + deltas vs mês anterior), gastos por categoria (top 6), contas, cartões e extrato recente — tudo via `aggregate`/`groupBy`.
- [x] `TrendChart` alimentado pelos snapshots, com seletor mês/ano/tudo filtrando por data e delta do período; guarda graciosa quando há < 2 snapshots.
- [x] Cards de Investimentos e Metas com empty state ("em breve") até os módulos 7–8.
- [x] Reconstrução retroativa do patrimônio (`reconstructNetWorthHistory`): série derivada de transações, valuations, movimentos de cofrinho e faturas — gráfico com histórico real desde o primeiro lançamento.

**Tela `/` (Visão geral):** patrimônio total com gráfico interativo e seletor de período; resumo do mês em barras; mini-cards de contas, cartões, donut de categorias, investimentos, metas & cofrinhos; tabela de extrato recente.

---

## 7. Módulo de Investimentos ✅

Independente de cartões; precisa só de Auth (e de Contas se aporte sair de uma conta).

- [x] Model `Holding` (`name, assetClass: enum, invested, currentValue, archivedAt`) — migration `investimentos`; CRUD + arquivar via `HoldingModal`.
- [x] Model `HoldingValuation` (`holdingId, date, value`, único por dia) — alimenta o gráfico de evolução (série por carry-forward, somando o último valor de cada ativo por data).
- [x] Aporte/resgate (`HoldingActionsModal`): atualiza `invested`/`currentValue` e, se uma conta for escolhida, gera `MOVIMENTACAO` (não conta como despesa) + ajusta o saldo. Resgate reduz `invested` proporcionalmente.
- [x] Atualização de preço manual ("Atualizar valor") grava nova valuation do dia; integração com API de cotações fica para depois.
- [x] Patrimônio total (módulo 6) agora inclui investimentos; card de Investimentos do dashboard saiu do "em breve".
- ℹ️ `dayPct`/`monthPct` dependem de ≥ 2 valuations em datas distintas — comportamento esperado (adensam conforme o uso), nada a implementar.

**Tela `/investimentos`:** 4 stats (investido, aplicado, rentabilidade, mês) + evolução da carteira (TrendChart) + donut de alocação por classe + tabela de ativos (valor/aplicado/dia/rentabilidade).

---

## 8. Módulo de Metas ✅

- [x] Model `Goal` (`id, userId, name, target, current, monthly`) — migration `metas`; CRUD via `GoalModal` (criar/editar/excluir).
- [x] Progresso (`current/target`, capado em 100%) e previsão de meses (`ceil((target-current)/monthly)`) calculados em `lib/goals.ts`; tile "Criar nova meta".
- [x] Guardar/Resgatar (`GoalProgressModal`, segmented): incrementa/decrementa `current` (resgate não passa do guardado). Aporte é tracking — não movimenta conta nesta etapa.
- [x] Card de Metas do dashboard saiu do "em breve": total guardado + top 3 metas com anel de progresso.
- [x] Vincular meta a cofrinho (usar saldo do cofrinho como `current`) — implementado no módulo 9 (`Goal.cofrinhoId`).

**Tela `/metas`:** 3 stats (guardado, objetivos, progresso médio) + um card por meta com anel de progresso, aporte mensal e previsão de conclusão + tile de criar meta.

---

## 9. Módulo de Cofrinhos ✅

- [x] Model `Cofrinho` (`name, target?, rule?, icon, hue, balance, archivedAt`) — migration `cofrinhos`; CRUD + arquivar via `CofrinhoModal` (arquivar exige saldo zerado).
- [x] Model `CofrinhoMovement` (`cofrinhoId, amount, date, kind: GUARDAR|RESGATAR|RENDIMENTO|AJUSTE`). Guardar/Resgatar (`CofrinhoActionsModal`) exige conta: gera `MOVIMENTACAO` + ajusta saldo da conta no mesmo `$transaction`. Resgate não passa do saldo.
- [x] Saldo dos cofrinhos entra em `accountsTotal` no patrimônio — guardar/resgatar é neutro no net worth (conta ↓/↑, cofrinho ↑/↓).
- [x] Rendimentos registrados em reais e ajustes de saldo com diferença assinada no histórico, sem alterar contas. Confirmação para ajuste e exclusão; leitura consistente e proteção contra operações concorrentes.
- [ ] Aplicar, com autorização, a migration `20261009150000_cofrinho_yields_and_adjustments` para habilitar a gravação de rendimentos e ajustes. Arquivo preparado, não executado.
- [x] Vínculo meta↔cofrinho (pendência do módulo 8): `Goal.cofrinhoId` único; meta vinculada usa o saldo do cofrinho como `current` e bloqueia guardar/resgatar pela tela de metas.
- [x] Card "Metas & cofrinhos" do dashboard mostra metas + linha de reserva dos cofrinhos.
- [x] `lib/finance-data.ts`: removidos os mocks `goals`/`Goal`. Restam `cofrinhos` (usado por ReservaIdeal até o módulo 11) e os mocks de relatórios (módulo 10).

**Tela `/cofrinhos`:** resumo compacto (total reservado, rendimentos registrados, ativos) e cards responsivos com meta, descrição e ações Guardar/Resgatar, Rendimento, Ajustar saldo e Extrato. Histórico filtrável por tipo, saldo após cada movimento, edição e exclusão com confirmação; feedback por toast.

---

## 10. Módulo de Relatórios ✅

Só queries de agregação — nenhuma tabela nova (`lib/reports.ts`; tipos/constantes client-safe em `lib/report-types.ts`).

- [x] Fluxo de caixa mensal (receitas × despesas) por mês do período; `MOVIMENTACAO` não conta como receita/despesa.
- [x] Categorias vs mês anterior: gasto por categoria no mês de referência (último do período) com delta % vs o mês imediatamente anterior; top 6.
- [x] Seletor de período por URL (`?periodo=6m|ano|ano-1`), navegação com `useTransition`; médias e taxa de poupança recalculadas.
- [x] Export CSV client-side do fluxo (Mês; Receitas; Despesas; Saldo) com BOM + `;` para Excel pt-BR. PDF fica para o módulo 12.
- [x] `lib/finance-data.ts` reduzido ao stub de `cofrinhos` (usado pela ReservaIdeal até o módulo 11); demais mocks removidos.

**Tela `/relatorios`:** receita/despesa média, taxa de poupança, barras agrupadas de fluxo de caixa e ranking de categorias com delta vs mês anterior.

---

## 11. Módulo de Calculadoras ✅

Quase nada de banco — os simuladores são client-side puros.

- [x] "Reserva ideal" lê o cofrinho de emergência real (`getEmergencyReserve`: cofrinho ativo com "emergência"/"reserva" no nome, maior saldo); dica com link para criar quando não há reserva.
- [x] `lib/finance-data.ts` removido — último mock saiu junto com este módulo.
- [x] Salvar simulações favoritas (model `SavedSimulation` + `SimulationBar` nas três abas: salvar, carregar e excluir cenários).

**Tela `/calculadoras`:** abas com 3 simuladores ao vivo — juros compostos (com gráfico "com juros" × "só aportes"), financiamento Tabela Price e reserva de emergência ideal.

---

## 12. Polimento (sem ordem rígida) ✅

- [x] Busca global da TopBar (transações, contas, cartões) — server action `searchEntities` com debounce 250ms, dropdown agrupado e navegação; tipos client-safe em `lib/search-types.ts`.
- [x] Botão "Adicionar" da TopBar abrindo lançamento rápido (reusa `TransactionModal`; contas/categorias vêm do layout do grupo `(app)`).
- [x] Notificações reais (`lib/notifications.ts`): fatura a vencer em ≤ 7 dias, meta atingida e cofrinho que bateu a meta; ponto no sino só quando há alertas.
- [x] Loading state (`app/(app)/loading.tsx`); empty states de usuário novo já cobertos em todas as telas ao longo dos módulos 3–11.
- [x] Export PDF dos relatórios (`lib/report-pdf.ts`): gerado 100% no browser com `jsPDF` (import dinâmico) — sem dependência de serverless/chromium, roda na Vercel. CSV segue do módulo 10.
- [~] Preferências de tema/accent no `User`: fora de escopo por decisão do usuário (segue em `localStorage`).

---

## 13. Módulo de Dívidas ✅

Adicionado a pedido: acompanhar valores pendentes a receber (emprestados) e a pagar.

- [x] Model `Debt` (`kind: A_RECEBER|A_PAGAR, counterpart, description?, amount, dueDate?, settledAt?, settleTransactionId?`) — migration `dividas`.
- [x] CRUD via `DebtModal`; baixa via `SettleDebtModal` — ao liquidar com conta, gera `MOVIMENTACAO` (não conta como receita/despesa) + ajusta o saldo; "Reabrir" e excluir revertem a baixa.
- [x] Tela `/dividas`: stats (a receber / a pagar / saldo líquido), cards de pendentes com vencimento/atraso e baixa, e histórico de liquidadas. Item na sidebar (ícone `debt`).
- [x] Card "Dívidas" no dashboard (a receber / a pagar / líquido + prévia das pendentes); notificações de vencimento (≤ 7 dias ou vencidas).
- _Decisão:_ o Patrimônio principal segue baseado em caixa (contas + investimentos − fatura); dívidas pendentes ficam num bloco próprio para não misturar valores incertos no net worth.

---

## Convenções

- Todo model de domínio tem `userId` + `createdAt/updatedAt`; toda query filtra por usuário da sessão.
- Valores monetários: `Decimal(14,2)` no Postgres; convertidos para `number` nos DTOs que vão para a UI (decidido no módulo 3).
- Mutações via server actions com revalidação; leituras nos Server Components das páginas, passando dados às views por props.
- Ao concluir cada módulo, remover a fatia correspondente de `lib/finance-data.ts`; o arquivo foi removido por completo no módulo 11.
