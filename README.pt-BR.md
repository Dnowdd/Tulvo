<div align="center">

<img src="app/icon.svg" alt="" width="72" />

# Tulvo

**Seu dinheiro num retrato honesto: contas, cartões, metas e investimentos num só lugar, com uma IA que lê os seus números em vez de chutar.**

[![Next.js](https://img.shields.io/badge/Next.js-16-000?logo=nextdotjs)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18-336791?logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![Prisma](https://img.shields.io/badge/Prisma-7-2d3748?logo=prisma)](https://www.prisma.io)
[![License: MIT](https://img.shields.io/badge/license-MIT-22c55e)](LICENSE)
[![Claude](https://img.shields.io/badge/IA-Claude-d97757)](https://www.anthropic.com/claude)

[English](README.md) · **Português (Brasil)**

**[Começar](#-começar)** · [Funcionalidades](#-funcionalidades) · [Assistente de IA](#-assistente-de-ia-com-a-sua-própria-chave) · [Meu Pluggy](#-meu-pluggy-open-finance-para-uso-pessoal) · [Hospedar](#-variáveis-de-ambiente)

</div>

<div align="center">
  <img src="docs/screenshots/dashboard.png" alt="Painel com patrimônio, resumo do mês, contas, cartões e gastos por categoria" width="100%" />
</div>

## Por que o Tulvo

A maioria dos apps de finanças pede a senha do seu banco ou obriga você a digitar cada cafezinho. Este fica no meio do caminho. Você importa o extrato que o banco já entrega, revisa o que mudou e mantém um extrato em que dá para confiar.

- 🧾 **Extrato confiável.** Importação de CSV e OFX com conciliação automática. O que já está no seu extrato é reconhecido e nunca entra duplicado.
- 💳 **Cartão do jeito certo.** A compra vai para a fatura e o pagamento da fatura é uma transferência, então nada é contado duas vezes.
- 🎯 **O quadro completo.** Contas, cofrinhos, investimentos, metas, dívidas e assinaturas somam um único patrimônio.
- ✨ **IA do seu jeito.** Cada pessoa usa a própria chave da Anthropic e escolhe o modelo. Ninguém paga a conta de ninguém.
- 🔌 **Open Finance para quem hospeda.** Rode localmente e puxe os dados dos seus bancos pelo Meu Pluggy, de graça.
- 📱 **Feito para o celular também.** Layout responsivo com barra de navegação inferior, tema claro e escuro.

## ✨ Funcionalidades

<table>
<tr>
<td width="50%" valign="top">

### Importação e conciliação de extrato

- Perfis de CSV do Santander e do Nubank, além de mapeamento de colunas para qualquer banco.
- Extratos OFX 1.x (SGML) e 2.x (XML), detectados pelo conteúdo, com texto em Windows-1252 ou UTF-8. O FITID do banco evita duplicatas ao reimportar e o saldo informado no arquivo entra na conferência do saldo final.
- Cada linha é comparada por ID do banco, valor, data e descrição, com nota de confiança.
- Divisão de faturas, transferências entre suas contas e sugestão de categoria.
- Tudo aparece numa prévia, e o saldo final é conferido antes de salvar.

</td>
<td width="50%" valign="top">
<img src="docs/screenshots/import.png" alt="Revisão da importação com lançamentos encontrados e novos" />
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/screenshots/cards.png" alt="Cartões de crédito com faturas abertas e limites" />
</td>
<td width="50%" valign="top">

### Cartões e faturas

- Fatura aberta, fechamento, vencimento e uso do limite por cartão.
- Pague a fatura de qualquer conta num passo só.
- Histórico de faturas de cada cartão.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### Metas, cofrinhos, investimentos e dívidas

- Metas com progresso e valor mensal sugerido.
- Cofrinhos que guardam dinheiro sem contar como gasto.
- Investimentos por classe de ativo, dívidas com simulação de quitação e calculadoras financeiras.

</td>
<td width="50%" valign="top">
<img src="docs/screenshots/goals.png" alt="Página de metas" />
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/screenshots/reports.png" alt="Relatórios com fluxo de caixa mensal" />
</td>
<td width="50%" valign="top">

### Relatórios

- Fluxo de caixa mensal com receitas, despesas e saldo de cada mês.
- Receita média, despesa média e taxa de poupança.
- Gastos por categoria comparados com o mês anterior.
- Exportação em CSV ou PDF.

</td>
</tr>
</table>

**Também tem:** busca global, notificações de vencimento, assinaturas, onboarding, exportação dos dados (JSON) e exclusão de conta (LGPD), verificação de e-mail e redefinição de senha com o [Resend](https://resend.com).

<div align="center">
  <img src="docs/screenshots/dashboard-dark.png" alt="Painel no tema escuro" width="72%" />
  &nbsp;
  <img src="docs/screenshots/mobile.png" alt="Painel no celular" width="24%" />
  <br />
  <sub>Tema escuro e layout no celular.</sub>
</div>

## 🚀 Começar

Você precisa de **Node.js 24+** e **Docker** (ou qualquer PostgreSQL 15+).

```bash
git clone https://github.com/Dnowdd/Minhas-Financas.git
cd Minhas-Financas
npm install

docker run -d --name minhas-financas-postgres \
  -e POSTGRES_USER=minhas_financas -e POSTGRES_PASSWORD=minhas_financas -e POSTGRES_DB=minhas_financas \
  -p 127.0.0.1:5432:5432 postgres:18

cp .env.example .env
# DATABASE_URL="postgresql://minhas_financas:minhas_financas@localhost:5432/minhas_financas"
# BETTER_AUTH_SECRET="$(openssl rand -base64 32)"

npx prisma migrate deploy
npm run dev
```

Abra http://localhost:3000 e crie uma conta. Sem `RESEND_API_KEY`, o link de verificação aparece no terminal.

<details>
<summary><b>Explorar com dados de exemplo</b></summary>

```bash
npm run db:seed-demo
DEMO_MODE=on npm run dev
```

A tela de login mostra **Explorar com dados de exemplo**, que entra numa conta compartilhada com cerca de 130 lançamentos realistas. No modo demo, essa conta não troca senha nem e-mail, não se exclui e não guarda chaves de API. Com `DEMO_MODE` desligado, o login da conta demo é recusado.

</details>

<details>
<summary><b>Verificações</b></summary>

```bash
npx tsc --noEmit   # tipos
npm run lint       # ESLint
npm test           # testes unitários (node:test)
npm run build      # build de produção
```

</details>

## 🤖 Assistente de IA (com a sua própria chave)

A IA é opcional, e cada pessoa liga para si em **Minha conta → Inteligência artificial**: cole uma [chave da API da Anthropic](https://console.anthropic.com/settings/keys) e escolha o modelo. A chave é validada na Anthropic, guardada criptografada (AES-256-GCM) e usada só nos pedidos daquela pessoa. O uso é cobrado na conta Anthropic dela.

| Modelo                        | Indicado para                    | Preço por milhão de tokens (entrada / saída) |
| ----------------------------- | -------------------------------- | -------------------------------------------- |
| **Claude Haiku 5.5** (padrão) | Dia a dia. Rápido e muito barato | US$ 0,10 / US$ 0,50                          |
| Claude Sonnet 5.5             | Análises mais longas             | US$ 2 / US$ 10                               |
| Claude Opus 5.5               | As respostas mais completas      | US$ 4 / US$ 20                               |

O que ela faz:

- **Assistente.** Um painel lateral (✨ na barra do topo) que responde perguntas como _"quanto gastei com comida este mês?"_. Ele lê seus dados por ferramentas somente leitura, restritas à sua conta: visão geral, busca de lançamentos, gastos no cartão, gastos por categoria e fluxo mensal. Não altera nada e não inventa números.
- **Escreva do seu jeito.** No diálogo de novo lançamento, digite _"uber 23,90 ontem no cartão Nubank"_ e o formulário se preenche.
- **Categorizar com IA.** Na importação de extrato, as linhas sem categoria recebem sugestões. Só a descrição e o valor são enviados.

<details>
<summary><b>Hospedando com uma chave compartilhada</b></summary>

No seu próprio servidor, você pode deixar todo mundo usar uma única chave:

```env
AI_SHARE_SERVER_KEY="on"
ANTHROPIC_API_KEY="sk-ant-..."
```

Quem salvar a própria chave continua usando a sua. Não ligue isso numa instância pública sem limite de requisições: cada pedido é cobrado de você.

O assistente usa a Messages API do Claude com o tool runner do SDK, e não os Managed Agents. Cada pessoa traz a própria chave e as ferramentas consultam o banco do próprio app, então o loop roda dentro da aplicação.

</details>

## 🔌 Meu Pluggy (Open Finance para uso pessoal)

O [Pluggy](https://pluggy.ai) é um agregador brasileiro de Open Finance. O programa **Meu Pluggy** deixa uma pessoa física ler **as próprias** contas pela API, de graça: até 5 conexões, com o próprio CPF e **sem uso comercial**.

Por isso a integração vem **desligada** e é pensada para quem hospeda o app para si:

```env
PLUGGY_ENABLED="on"   # mantenha "off" em qualquer instância pública ou comercial
```

> [!IMPORTANT]
> O Meu Pluggy é só para uso pessoal. Ligar numa instância pública para outras pessoas violaria os termos. Oferecer Open Finance para terceiros exige contrato comercial com o Pluggy, e virar participante do Open Finance exige autorização do Banco Central. Nenhum dos dois é viável para um projeto pessoal. Use na sua máquina.

**Como configurar**

1. Crie uma conta em [meu.pluggy.ai](https://meu.pluggy.ai) e conecte seus bancos.
2. Siga o [guia de uso pessoal do Pluggy](https://docs.pluggy.ai/docs/guides/meu-pluggy-personal-use) para pegar o **Client ID**, o **Client Secret** e o **ID (item)** de cada conexão. Contas pessoais não listam conexões pela API, então copie os IDs à mão.
3. Rode o app com `PLUGGY_ENABLED=on`. Em **Minha conta → Meu Pluggy**, cole as credenciais e clique em **Salvar e testar**.
4. Em **Contas**, vincule uma conta bancária a uma conta existente ou crie uma no Tulvo. Em **Cartões**, vincule um cartão de crédito que você já cadastrou. Você pode buscar lançamentos anteriores ao vincular ou começar de hoje.
5. Clique em **Buscar lançamentos** no vínculo ou ative **Sincronizar automaticamente** para a conta ou o cartão. A busca automática roda enquanto o Tulvo está aberto. Cada vínculo mostra quando o Tulvo buscou os lançamentos, quando o banco atualizou os dados se esse horário estiver disponível, e quantos lançamentos foram adicionados, já estavam no extrato ou foram para revisão.

O CSV, o OFX e o Pluggy usam as mesmas regras para reconhecer lançamentos bancários já registrados. Possíveis duplicatas e transferências vão para revisão. Cada cartão começa com uma revisão manual. Com **Importar compras confirmadas automaticamente** ativo nas configurações do vínculo, o Tulvo pode vincular ou adicionar novas compras à vista sem ambiguidade depois dessa revisão. Parcelas, compras parecidas, alterações e estornos continuam na fila. Cada pessoa cadastra suas próprias credenciais. Desvincular preserva os lançamentos salvos no Tulvo.

Cartões vinculados podem mostrar bandeira, limites, fechamento, vencimento e faturas recentes informados pelo banco, quando a conexão fornece esses dados. Em **Cofrinhos**, busque os dados do banco para consultar saldos reservados e os investimentos compatíveis. Você pode vincular uma posição a um cofrinho existente e ver o último saldo informado ao lado dele. Os totais do Tulvo continuam usando os registros locais.

Para importar uma vez, use **Extrato → Importar extrato → Meu Pluggy**, escolha uma conta do banco e revise antes de salvar. Arquivos CSV e OFX continuam disponíveis no mesmo menu.

## 🔧 Variáveis de ambiente

| Variável                                   | Obrigatória       | Para que serve                                                                       |
| ------------------------------------------ | ----------------- | ------------------------------------------------------------------------------------ |
| `DATABASE_URL`                             | sim               | Conexão com o PostgreSQL                                                             |
| `BETTER_AUTH_SECRET`                       | sim               | Segredo das sessões (`openssl rand -base64 32`)                                      |
| `BETTER_AUTH_URL`                          | sim               | URL pública do app                                                                   |
| `RESEND_API_KEY`                           | produção          | Envia e-mails de verificação e redefinição de senha. Em dev, os links vão para o log |
| `EMAIL_FROM`                               | produção          | Remetente, ex.: `Tulvo <nao-responda@seu-dominio.com>`                               |
| `CONTACT_EMAIL`                            | build de produção | Contato exibido nos Termos e na Privacidade                                          |
| `AUTH_RATE_LIMIT`                          | não               | O limite de tentativas fica ligado em produção. Use `on` para testar em dev          |
| `DEMO_MODE`, `DEMO_EMAIL`, `DEMO_PASSWORD` | não               | Conta demo compartilhada                                                             |
| `AI_SHARE_SERVER_KEY`, `ANTHROPIC_API_KEY` | não               | Compartilha uma chave da Anthropic com todo mundo                                    |
| `AI_ENCRYPTION_KEY`                        | não               | Criptografa chaves e segredos guardados. Usa o `BETTER_AUTH_SECRET` se vazio         |
| `PLUGGY_ENABLED`                           | não               | Liga a integração com o Meu Pluggy (só para quem hospeda para si)                    |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | não               | Login com Google. Sem as duas, o botão do Google não aparece                         |
| `CRON_SECRET`                              | para lembretes    | Protege `POST /api/cron/reminders`. Sem ele a rota sempre responde 401               |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`    | não               | Chaves do Web Push. Sem as duas, nenhuma opção de push aparece                       |
| `VAPID_SUBJECT`                            | não               | Contato `mailto:` ou `https:` enviado aos serviços de push (padrão: `CONTACT_EMAIL`) |

Para o login com Google, crie um cliente OAuth do tipo **Aplicativo da Web** no Google Cloud Console e cadastre `<BETTER_AUTH_URL>/api/auth/callback/google` como URI de redirecionamento autorizado (ex.: `http://localhost:3000/api/auth/callback/google`). As chaves de acesso (passkeys) usam o domínio de `BETTER_AUTH_URL`, então mantenha essa URL igual à que as pessoas acessam.

### ⏰ Lembretes por e-mail e push

O Tulvo envia um resumo diário de contas, faturas, orçamentos e metas por e-mail e, opcionalmente, como notificação push. Cada pessoa escolhe os canais, sobre o que ser lembrada e o horário em **Minha conta → Lembretes**. Por padrão o resumo por e-mail vem ativado para contas e faturas, e o push desativado. Todo e-mail tem um link assinado para cancelar a inscrição com um clique. A conta demo nunca recebe lembretes.

Algo precisa chamar a rota do agendador a cada 15 minutos. Ela é idempotente: cada lembrete sai uma vez por canal, então chamar mais vezes é seguro.

```bash
curl -X POST https://seu-app/api/cron/reminders -H "Authorization: Bearer $CRON_SECRET"
```

- **AWS (o `infra/` deste repositório)**: passe `--parameters CronSecret=<segredo>` no `cdk deploy`. Uma regra do EventBridge invoca a função a cada 15 minutos. Com `CronSecret` vazio a regra fica desativada. `VapidPublicKey`, `VapidPrivateKey` e `VapidSubject` ativam o push.
- **Vercel**: adicione um cron no `vercel.json` (`{ "crons": [{ "path": "/api/cron/reminders", "schedule": "*/15 * * * *" }] }`). A Vercel envia o `CRON_SECRET` como bearer token.
- **Qualquer outro lugar**: `cron` do sistema ou um workflow do GitHub Actions com `schedule: - cron: "*/15 * * * *"` rodando o `curl` acima.

Para o push, gere as chaves VAPID uma vez e mantenha a privada em segredo:

```bash
npx web-push generate-vapid-keys
```

Sem `RESEND_API_KEY`, o resumo é registrado no console do servidor em desenvolvimento. O push exige HTTPS (ou `localhost`); no iPhone o app precisa estar instalado na Tela de Início antes.

> [!WARNING]
> As chaves de API e os segredos do Pluggy são criptografados com `AI_ENCRYPTION_KEY` (ou `BETTER_AUTH_SECRET`). Se você trocar esse valor, cada pessoa precisa cadastrar as chaves de novo.

## 🏗 Como funciona

```mermaid
flowchart LR
  B[Navegador] -->|Server Actions| N[Next.js 16 App Router]
  N --> P[(PostgreSQL via Prisma 7)]
  N -->|Better Auth| P
  N -->|chave da pessoa| C[API do Claude]
  N -->|só auto-hospedado| G[API do Pluggy]
  N -->|e-mails| R[Resend]
  G -. CSV canônico .-> I[Revisão da importação]
  I --> P
```

<details>
<summary><b>Estrutura do projeto</b></summary>

```
app/                 rotas (App Router), o grupo (app) exige login
  api/ai/chat/       endpoint do assistente
components/          UI por funcionalidade (dashboard, extrato, cartoes, ai, pluggy...)
emails/              templates react-email
lib/
  actions/           server actions, todas filtradas por userId
  ai/                cliente do Claude, modelos, ferramentas, criptografia de chaves
  pluggy/            cliente do Pluggy e conversão do extrato
  statement-*.ts     leitura de CSV/OFX, identidade e conciliação
prisma/              schema e migrações
scripts/seed-demo.ts dados de demonstração determinísticos
tests/               testes unitários com node:test
proxy.ts             middleware das requisições
```

</details>

## 🔒 Privacidade e segurança

- Toda server action e consulta é restrita à pessoa logada.
- As sessões são revogadas na hora ao redefinir a senha, sem janela de cache de cookie.
- Os endpoints de autenticação têm limite de tentativas guardado no banco.
- Cabeçalhos de segurança rígidos e Content Security Policy.
- Chaves de API e segredos do Pluggy ficam criptografados no banco. O navegador nunca os vê.
- Cada pessoa pode baixar todos os seus dados em JSON ou excluir a conta quando quiser.

## 🤝 Contribuindo

Issues e pull requests são bem-vindos. Antes de abrir um PR, rode as verificações acima. Código e commits ficam em inglês, no padrão [Conventional Commits](https://www.conventionalcommits.org). Os textos da interface ficam em `messages/`, em inglês e em português.

## 📄 Licença

[MIT](LICENSE). As logos de marcas exibidas no app pertencem aos seus donos e servem só para identificar empresas.

<div align="center">
  <sub>Feito com carinho no Brasil 🇧🇷</sub>
</div>
