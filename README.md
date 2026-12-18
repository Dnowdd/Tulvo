<div align="center">

<img src="app/icon.svg" alt="" width="72" />

# Tulvo

**Your money, one honest picture: accounts, cards, goals and investments in one place, with an AI that reads your numbers instead of guessing them.**

[![Next.js](https://img.shields.io/badge/Next.js-16-000?logo=nextdotjs)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18-336791?logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![Prisma](https://img.shields.io/badge/Prisma-7-2d3748?logo=prisma)](https://www.prisma.io)
[![License: MIT](https://img.shields.io/badge/license-MIT-22c55e)](LICENSE)
[![Claude](https://img.shields.io/badge/AI-Claude-d97757)](https://www.anthropic.com/claude)

**English** · [Português (Brasil)](README.pt-BR.md)

**[Quick start](#-quick-start)** · [Features](#-features) · [AI assistant](#-ai-assistant-bring-your-own-key) · [Meu Pluggy](#-meu-pluggy-open-finance-for-personal-use) · [Self-hosting](#-environment-variables)

</div>

> [!NOTE]
> The interface is available in English and Brazilian Portuguese. The app is built around Brazilian banking: Pix, card invoices and CSV/OFX exports from Brazilian banks.

<div align="center">
  <img src="docs/screenshots/dashboard.png" alt="Dashboard with net worth, monthly summary, accounts, cards and spending by category" width="100%" />
</div>

## Why Tulvo

Most personal finance apps either want your bank password or make you type every coffee by hand. This one sits in the middle. Import the statement your bank already gives you, review what changed, and keep a ledger you trust.

- 🧾 **Statements you can trust.** CSV and OFX import with automatic reconciliation. Lines already in your ledger are recognized and never duplicated.
- 💳 **Cards done right.** Purchases go to the card invoice, and paying the invoice is a transfer, so nothing is counted twice.
- 🎯 **The whole picture.** Accounts, savings jars, investments, goals, debts and subscriptions roll up into one net worth.
- ✨ **AI on your terms.** Each user brings their own Anthropic key and picks the model. Nothing is billed to anyone else.
- 🔌 **Open Finance for self-hosters.** Run it locally and pull your own bank data through Meu Pluggy, for free.
- 📱 **Built for the phone too.** A responsive layout with a bottom navigation bar, light and dark themes.

## ✨ Features

<table>
<tr>
<td width="50%" valign="top">

### Statement import and reconciliation

- Santander and Nubank CSV profiles, plus custom column mapping for any bank.
- OFX 1.x (SGML) and 2.x (XML) bank statements, detected by content, with Windows-1252 and UTF-8 bodies. The bank's FITID keeps re-imports idempotent and the ledger balance feeds the closing balance check.
- Each line is matched by bank id, amount, date and description, with a confidence score.
- Card invoice splits, transfers between your own accounts and category suggestions.
- Every change is previewed, and the final balance is checked before saving.

</td>
<td width="50%" valign="top">
<img src="docs/screenshots/import.png" alt="Import review with matched and new lines" />
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/screenshots/cards.png" alt="Credit cards with open invoices and limits" />
</td>
<td width="50%" valign="top">

### Credit cards and invoices

- Open invoice, closing and due dates, limit usage per card.
- Pay an invoice from any account in one step.
- Invoice history for each card.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### Goals, savings jars, investments and debts

- Goals with progress and monthly targets.
- Savings jars (cofrinhos) that move money without counting it as spending.
- Investments by asset class, debts with payoff simulations, and financial calculators.

</td>
<td width="50%" valign="top">
<img src="docs/screenshots/goals.png" alt="Goals page" />
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/screenshots/reports.png" alt="Reports with monthly cash flow" />
</td>
<td width="50%" valign="top">

### Reports

- Monthly cash flow with income, expenses and net for each month.
- Average income, average expenses and savings rate.
- Spending by category compared with the previous month.
- Export to CSV or PDF.

</td>
</tr>
</table>

**Also included:** global search, notifications for due dates, subscriptions, onboarding, data export (JSON) and account deletion (LGPD), email verification and password reset with [Resend](https://resend.com).

<div align="center">
  <img src="docs/screenshots/dashboard-dark.png" alt="Dashboard in dark mode" width="72%" />
  &nbsp;
  <img src="docs/screenshots/mobile.png" alt="Dashboard on a phone" width="24%" />
  <br />
  <sub>Dark mode and the mobile layout.</sub>
</div>

## 🚀 Quick start

You need **Node.js 24+** and **Docker** (or any PostgreSQL 15+).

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

Open http://localhost:3000 and create an account. Without `RESEND_API_KEY`, the verification link is printed in the terminal.

<details>
<summary><b>Explore with sample data</b></summary>

```bash
npm run db:seed-demo
DEMO_MODE=on npm run dev
```

The login page shows **Explorar com dados de exemplo**, which signs into a shared account with about 130 realistic transactions. In demo mode the account cannot change its password or email, delete itself or store API keys. With `DEMO_MODE` off, the demo login is refused.

</details>

<details>
<summary><b>Checks</b></summary>

```bash
npx tsc --noEmit   # types
npm run lint       # ESLint
npm test           # unit tests (node:test)
npm run build      # production build
```

</details>

## 🤖 AI assistant (bring your own key)

AI is optional, and each user turns it on for themselves in **Minha conta → Inteligência artificial**: paste an [Anthropic API key](https://console.anthropic.com/settings/keys) and choose a model. The key is checked with Anthropic, stored encrypted (AES-256-GCM) and only used for that user's requests. Usage is billed to their own Anthropic account.

| Model                          | Good for                          | Price per million tokens (input / output) |
| ------------------------------ | --------------------------------- | ----------------------------------------- |
| **Claude Haiku 5.5** (default) | Everyday use. Fast and very cheap | $0.10 / $0.50                             |
| Claude Sonnet 5.5              | Longer analyses                   | $2 / $10                                  |
| Claude Opus 5.5                | The most thorough answers         | $4 / $20                                  |

What it does:

- **Assistant.** A side panel (✨ in the top bar) that answers questions like _"how much did I spend on food this month?"_. It reads your data through read-only tools scoped to your account: overview, transaction search, card expenses, spending by category and monthly cash flow. It never changes anything, and it never makes up numbers.
- **Write it your way.** In the add-transaction dialog, type _"uber 23,90 yesterday on the Nubank card"_ and the form fills itself.
- **Categorize with AI.** During a statement import, uncategorized lines get suggested categories. Only descriptions and amounts are sent.

<details>
<summary><b>Self-hosting with a shared key</b></summary>

On your own server you can let every user share one key:

```env
AI_SHARE_SERVER_KEY="on"
ANTHROPIC_API_KEY="sk-ant-..."
```

Users who save their own key still use it. Don't turn this on for a public instance unless you add rate limiting: every request is billed to you.

The assistant uses the Claude Messages API with the SDK tool runner, not Managed Agents. Each user brings their own key and the tools query this app's own database, so the loop runs inside the app.

</details>

## 🔌 Meu Pluggy (Open Finance for personal use)

[Pluggy](https://pluggy.ai) is a Brazilian Open Finance aggregator. Its **Meu Pluggy** program lets an individual read **their own** bank accounts through the API for free: up to 5 connections, using their own CPF, and **no commercial use**.

That's why this integration is **off by default** and meant for self-hosting:

```env
PLUGGY_ENABLED="on"   # keep "off" on any public or commercial deployment
```

> [!IMPORTANT]
> Meu Pluggy is for personal use only. Running it on a public instance for other people would break its terms. Offering Open Finance to other people needs a commercial Pluggy contract, and becoming an Open Finance participant yourself requires authorization from the Brazilian Central Bank (BACEN). Neither is realistic for a hobby project. Keep it on your own machine.

**Setup**

1. Create an account at [meu.pluggy.ai](https://meu.pluggy.ai) and connect your banks.
2. Follow [Pluggy's personal-use guide](https://docs.pluggy.ai/docs/guides/meu-pluggy-personal-use) to get your **Client ID**, **Client Secret** and the **item ID** of each connection. Personal accounts can't list items through the API, so copy them by hand.
3. Start the app with `PLUGGY_ENABLED=on`. Under **My account → Meu Pluggy**, enter your credentials and select **Save and test**.
4. In **Accounts**, connect a bank account to an existing Tulvo account or create one. In **Cards**, link an existing credit card. You can fetch past transactions while linking or start from today.
5. Select **Fetch transactions** on a linked account or turn on **Sync automatically** for that account or card. Automatic sync runs while Tulvo is open. Each link shows when Tulvo last fetched transactions, when the bank updated its data if available, and how many transactions were added, already recorded or sent to review.

CSV, OFX and Pluggy use the same matching rules for known bank transactions. Possible duplicates and transfers go to review. Each card starts with a manual review. With **Import confirmed purchases automatically** enabled in its connection settings, Tulvo can match or add new, unambiguous purchases paid in full after that review. Installments, similar purchases, changes and refunds still need review. Each user supplies their own credentials. Unlinking a source keeps the entries already saved in Tulvo.

Linked cards can display the bank’s reported network, limits, closing and due dates, and recent bills when the connection provides them. In **Savings jars**, select **Fetch bank data** to view reserved balances and eligible investments. You can link a position to an existing savings jar to see its latest reported balance alongside the jar. Tulvo’s totals continue to use local records.

For a one-time import, use **Statement → Import statement → Meu Pluggy**, select a bank account, and review before saving. CSV and OFX files remain available from the same menu.

## 🔧 Environment variables

| Variable                                   | Required         | What it does                                                                      |
| ------------------------------------------ | ---------------- | --------------------------------------------------------------------------------- |
| `DATABASE_URL`                             | yes              | PostgreSQL connection string                                                      |
| `BETTER_AUTH_SECRET`                       | yes              | Session secret (`openssl rand -base64 32`)                                        |
| `BETTER_AUTH_URL`                          | yes              | Public URL of the app                                                             |
| `RESEND_API_KEY`                           | production       | Sends verification and password reset emails. In dev, links are logged            |
| `EMAIL_FROM`                               | production       | Sender, e.g. `Tulvo <no-reply@your-domain.com>`                                   |
| `CONTACT_EMAIL`                            | production build | Contact shown on the Terms and Privacy pages                                      |
| `AUTH_RATE_LIMIT`                          | no               | Rate limiting is on in production. Set `on` to test it in dev                     |
| `DEMO_MODE`, `DEMO_EMAIL`, `DEMO_PASSWORD` | no               | Shared demo account                                                               |
| `AI_SHARE_SERVER_KEY`, `ANTHROPIC_API_KEY` | no               | Share one Anthropic key with every user                                           |
| `AI_ENCRYPTION_KEY`                        | no               | Encrypts stored keys and secrets. Falls back to `BETTER_AUTH_SECRET`              |
| `PLUGGY_ENABLED`                           | no               | Turns on the Meu Pluggy integration (self-hosting only)                           |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | no               | Google sign-in. Without both, no Google button is shown                           |
| `CRON_SECRET`                              | for reminders    | Protects `POST /api/cron/reminders`. Without it the route always answers 401      |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`    | no               | Web Push keys. Without both, no push option is shown                              |
| `VAPID_SUBJECT`                            | no               | `mailto:` or `https:` contact sent to push services (defaults to `CONTACT_EMAIL`) |

For Google sign-in, create an OAuth client of type **Web application** in the Google Cloud Console and add `<BETTER_AUTH_URL>/api/auth/callback/google` as an authorized redirect URI (e.g. `http://localhost:3000/api/auth/callback/google`). Passkeys are bound to the domain of `BETTER_AUTH_URL`, so keep it equal to the URL people open.

### ⏰ Reminders by email and push

Tulvo sends a daily digest of bills, invoices, budgets and goals by email, and optionally as push notifications. Each person picks the channels, what to be reminded about and the hour in **My account → Reminders**. By default the email digest is on for bills and invoices and push is off. Every email has a signed one-click unsubscribe link. The demo account never receives reminders.

Something has to call the scheduler route every 15 minutes. It is idempotent: each reminder is sent once per channel, so calling it more often is safe.

```bash
curl -X POST https://your-app/api/cron/reminders -H "Authorization: Bearer $CRON_SECRET"
```

- **AWS (this repo's `infra/`)**: pass `--parameters CronSecret=<secret>` to `cdk deploy`. An EventBridge rule then invokes the function every 15 minutes. With an empty `CronSecret` the rule stays disabled. `VapidPublicKey`, `VapidPrivateKey` and `VapidSubject` enable push.
- **Vercel**: add a cron in `vercel.json` (`{ "crons": [{ "path": "/api/cron/reminders", "schedule": "*/15 * * * *" }] }`). Vercel sends `CRON_SECRET` as a bearer token.
- **Anywhere else**: system `cron` or a GitHub Actions workflow with `schedule: - cron: "*/15 * * * *"` running the `curl` above.

For push, generate the VAPID keys once and keep the private one secret:

```bash
npx web-push generate-vapid-keys
```

Without `RESEND_API_KEY` the digest is logged to the server console in development. Push needs HTTPS (or `localhost`); on iPhone the app must be installed to the Home Screen first.

> [!WARNING]
> Stored API keys and Pluggy secrets are encrypted with `AI_ENCRYPTION_KEY` (or `BETTER_AUTH_SECRET`). If you change it, users have to enter their keys again.

## 🏗 How it works

```mermaid
flowchart LR
  B[Browser] -->|Server Actions| N[Next.js 16 App Router]
  N --> P[(PostgreSQL via Prisma 7)]
  N -->|Better Auth| P
  N -->|user's own key| C[Claude API]
  N -->|self-hosted only| G[Pluggy API]
  N -->|emails| R[Resend]
  G -. canonical CSV .-> I[Import review]
  I --> P
```

<details>
<summary><b>Project layout</b></summary>

```
app/                 routes (App Router), (app) group is authenticated
  api/ai/chat/       assistant endpoint
components/          UI by feature (dashboard, extrato, cartoes, ai, pluggy...)
emails/              react-email templates
lib/
  actions/           server actions, every one scoped by userId
  ai/                Claude client, models, tools, key encryption
  pluggy/            Pluggy client and statement conversion
  statement-*.ts     CSV/OFX parsing, identity and reconciliation
prisma/              schema and migrations
scripts/seed-demo.ts deterministic demo data
tests/               node:test unit tests
proxy.ts             request middleware
```

</details>

## 🔒 Privacy and security

- Every server action and query is scoped to the signed-in user.
- Sessions are revoked immediately on password reset, with no cookie cache window.
- Auth endpoints are rate limited and backed by the database.
- Strict security headers and a Content Security Policy.
- API keys and Pluggy secrets are encrypted at rest. The browser never sees them.
- Users can download all their data as JSON or delete their account at any time.

## 🤝 Contributing

Issues and pull requests are welcome. Before opening a PR, run the checks above. Code and commits are in English, using [Conventional Commits](https://www.conventionalcommits.org). The interface copy lives in `messages/`, in English and Portuguese.

## 📄 License

[MIT](LICENSE). Brand logos shown in the app belong to their owners and are used only to identify merchants.

<div align="center">
  <sub>Built with care in Brazil 🇧🇷</sub>
</div>
