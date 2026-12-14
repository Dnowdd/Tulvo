# TODO

Lista viva do relançamento. Cada item vira um commit quando fica pronto.

## Decisões

- [x] Nome novo do app: **Tulvo** (tulvo.app e tulvo.com.br livres em 2026-12-11)
- [x] Licença: MIT

## Base visual

- [x] Instalar o Motion e criar primitivas de animação (entrada, lista em cascata, números, layout, modais)
- [x] Revisar tokens: raios "bubble", sombras suaves, superfícies, tipografia
- [x] Botões, chips, segmentados, inputs e selects no novo estilo
- [x] Modais e popovers com animação de entrada e saída (sheet no mobile)

## Estrutura

- [x] Sidebar nova
- [x] Header novo com busca e "Adicionar" mesclados
- [x] Navegação mobile nova (barra inferior e sheets)

## Telas

- [x] Visão geral sem espaços vazios
- [x] Extrato
- [x] Contas
- [x] Cartões
- [x] Assinaturas
- [x] Investimentos
- [x] Metas e cofrinhos
- [x] Dívidas
- [x] Calculadoras
- [x] Relatórios
- [x] Minha conta
- [x] Login e cadastro

## Empresas (logos nos lançamentos)

- [x] Modelo de empresa: catálogo pronto e empresas criadas pelo usuário, com imagem
- [x] Catálogo inicial com as empresas mais comuns no Brasil
- [x] Select de empresa com busca e paginação, e cadastro rápido
- [x] Reconhecimento inteligente pelo nome (acentos, maiúsculas, erros de digitação e fonética)
- [x] Empresa em lançamentos, assinaturas, compras no cartão e importação
- [x] Logo da empresa nas listas

## Depois do visual

- [x] Trocar o nome no app, e-mails, README e metadados
- [x] Arquivo de licença
- [x] i18n: pt-BR e en-US
- [ ] Atualizar README e screenshots

## Open Finance

### Base disponível

- [x] Vincular contas e cartões do Meu Pluggy aos registros do Tulvo, com busca manual ou automática enquanto o app está aberto.
- [x] Conciliar lançamentos do CSV e do Pluggy nas duas ordens e encaminhar casos ambíguos para revisão com motivo e possíveis correspondências.
- [x] Exibir os horários do banco e do Tulvo, o resumo da última busca e os avisos de reconexão por vínculo.
- [x] Mostrar limites, vencimento e faturas compartilhados pelo banco, com opção de importar automaticamente compras à vista confirmadas após a revisão inicial.
- [x] Exibir saldos reservados e posições de renda fixa, com vínculo informativo a cofrinhos existentes sem duplicar o patrimônio.

### P0 · Conferência e correção

- [ ] **Conferência de saldo por conta.** Comparar saldos do banco e do Tulvo na mesma data de referência, mostrar quanto da diferença pode ser explicado por pendências e destacar a diferença restante.
- [ ] **Histórico de sincronizações.** Registrar período, origem, lançamentos adicionados ou reconhecidos, pendências e falhas, com acesso aos lançamentos de cada lote.
- [ ] **Fila unificada de revisão.** Reunir contas e cartões por motivo e permitir confirmar juntas as duas pontas de uma transferência.
- [ ] **Desfazer um lote.** Mostrar o impacto antes de reverter e pedir uma decisão sobre lançamentos já editados, conciliados ou usados no pagamento de uma fatura.
- [ ] **Cobertura do extrato.** Mostrar períodos consultados com sucesso e permitir reconsultar um intervalo ou preencher lacunas por CSV.
- [ ] **Origem dos lançamentos.** Mostrar se vieram de CSV, Pluggy ou cadastro manual, quando entraram e como foram vinculados a um lançamento existente.

### P1 · Conexões e automação

- [ ] **Central de conexões.** Reunir contas, cartões, horários, problemas e ações por banco. Distinguir produtos compartilhados, produtos ausentes e consultas que falharam. [Cobertura dos conectores](https://docs.pluggy.ai/en/docs/connections/connectors-coverage)
- [ ] **Consentimento e reconexão.** Mostrar vencimento quando informado, avisar antes de expirar e retomar a busca depois da reautorização preservando os vínculos. [Consentimentos no Pluggy](https://v2.docs.pluggy.ai/en/docs/connections/consents)
- [ ] **Sincronização em lote.** Buscar todas as conexões com progresso individual e repetir apenas as que falharam. Manter a busca automática local com o app aberto.
- [ ] **Controles por conta e cartão.** Oferecer modos de consulta, revisão e importação automática dos casos seguros, com pausa e prévia de períodos anteriores.
- [ ] **Regras pessoais.** Salvar correções de estabelecimento, categoria e descrição, com prévia dos lançamentos que seriam afetados.
- [ ] **Avisos agrupados.** Reunir reconexões, diferenças de saldo, faturas perto do vencimento e pendências antigas.

### P2 · Cartões

- [ ] **Conferência de fatura.** Comparar a fatura bancária com os gastos locais e destacar compras ausentes, diferenças e pagamentos parciais.
- [ ] **Parcelamentos.** Agrupar parcelas por compra, mostrar as que já entraram na fatura e projetar as que faltam pagar.
- [ ] **Compras pendentes.** Mostrar autorizações provisórias e ligá-las ao lançamento confirmado quando houver correspondência.
- [ ] **Estornos e ajustes.** Sugerir a compra original e oferecer uma ação explícita para conciliar estornos totais, parciais e tarifas.
- [ ] **Cartões adicionais e virtuais.** Identificar a origem da compra quando houver dados suficientes e consolidar na fatura correta.

### P3 · Patrimônio e planejamento

- [ ] **Posições de investimento.** Vincular posições do banco à carteira, guardar histórico de valor e permitir a escolha entre o valor local e o informado pelo banco.
- [ ] **Movimentos de investimento.** Conciliar aportes, resgates, rendimentos e vencimentos entre a carteira e a conta correspondente.
- [ ] **Empréstimos e financiamentos.** Vincular contratos às dívidas cadastradas e acompanhar saldo devedor, parcelas e pagamentos quando compartilhados.
- [ ] **Assinaturas e recorrências.** Sugerir assinaturas a partir do extrato, indicar reajustes e estimar a próxima cobrança.
- [ ] **Projeção de caixa.** Estimar o saldo até o próximo salário considerando faturas, parcelas e recorrências, com distinção entre valores confirmados e estimados.
- [ ] **Contas internacionais.** Preservar moeda original, valor convertido e câmbio informado, com saldos por moeda e totais em reais.

### P4 · Produto

- [ ] **Validação por instituição.** Testar desconexão, reautorização, dados atrasados, respostas parciais e buscas repetidas. Registrar quais produtos foram validados em cada conexão.
- [ ] **Controle sobre dados importados.** Exportar histórico e vínculos e permitir escolher o destino dos dados já armazenados ao desconectar uma instituição.
- [ ] **Integração comercial.** Validar a contratação e a experiência de conexão para terceiros. O Meu Pluggy atual é voltado a uso pessoal. [Guia de uso pessoal](https://docs.pluggy.ai/en/docs/guides/meu-pluggy-personal-use)
- [ ] **Pagamentos pelo Tulvo.** Avaliar a iniciação de pagamentos como projeto próprio, com consentimento, confirmação, acompanhamento e conciliação. [Open Finance no Banco Central](https://www.bcb.gov.br/meubc/faqs/s/open-finance)
