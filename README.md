<div align="center">
  <img src="frontend/public/brand/pennypilot.png" width="84" height="84" alt="PennyPilot paper plane logo">
  <h1>PennyPilot</h1>
  <p>A personal finance ledger for following every rupee across accounts.</p>
  <p><strong><a href="https://pennypilot-2t7o.onrender.com">Open live demo</a></strong> · <a href="#try-it">Walkthrough</a> · <a href="#import-a-statement">Import a statement</a> · <a href="#run-your-own-ledger">Run your own ledger</a></p>
</div>

![PennyPilot overview showing account balances, six months of cash flow, and recent transactions](docs/overview.jpg)

## Try it

Start with **Overview** to see how much came in, how much went out, and what remains across your accounts. Change the reporting month to move the six-month chart and transaction list together.

| Workspace | What you can do |
| --- | --- |
| **Overview** | Compare income and spending across six months. Total balance includes all recorded activity. |
| **Ledger** | Filter by account, transaction type, merchant, category, or date text. Export the matching rows. |
| **Accounts** | Track bank, cash, and credit card balances. Enter debt as a negative opening balance. |
| **Budgets** | Set monthly category limits and compare each limit with recorded expenses. |

**Try a transfer.** Move ₹500 from your bank account to your wallet. Both balances change, while total balance and monthly spending stay the same.

## Import a statement

Save your statement as CSV with one transaction per row. Amounts are in rupees. Use negative values for expenses and positive values for income.

~~~csv
Date,Merchant,Amount,Category
2026-11-01,Salary,60000,Salary
2026-11-03,Metro pass,-1100,Transport
2026-11-04,Neighbourhood market,-425.50,Groceries
~~~

1. Open **Import CSV** and choose the account that issued the statement.
2. Select the file and map its column names. Dates use YYYY-MM-DD. Category is optional.
3. Select **Preview statement** to see new rows and likely duplicates, then confirm the import.

Matching uses account, date, merchant, direction and amount. If two identical purchases appear on a statement and only one is already recorded, the importer adds the second. It checks again when you confirm.

## Run your own ledger

From the repository root, build and start the single container with Podman.

~~~sh
podman build -t pennypilot .
podman run --rm --name pennypilot \
  -p 127.0.0.1:8091:8080 \
  -v pennypilot-data:/app/data \
  pennypilot
~~~

Open **http://localhost:8091**. The named volume keeps your ledger across container restarts. The local app is single-user and has no login. The loopback port binding keeps access on your machine.

## Inside the package

| Layer | Implementation |
| --- | --- |
| Interface | React and Vite. FastAPI serves the compiled frontend and API on the same origin. |
| Ledger | SQLite stores opening balances, transactions and limits in integer paise. |
| Hosted demo | Render runs the Docker image with PENNYPILOT_DEMO=1. A browser cookie selects an isolated ledger preloaded with six months of fictional activity. |
| Health check | GET /api/health returns the service status. |

Demo cookies last 24 hours, and a Render restart or redeploy can reset demo records. Use fictional data in the hosted workspace.

## Currency and exchange rates

Open **Settings · Currency** to choose a display currency and enter the INR value of one unit. **Swap direction** reverses the calculator. Applying a display rate changes how balances appear. Billing records keep the exchange rate used when they were saved.

Choose the billing currency when recording a transaction. The ledger shows the original amount and rate. Account openings, budget limits, CSV statements, and exports use INR. Posted conversions round to the nearest paise, with half a paise rounded up.

### Automatic exchange rates

Supported currencies: ₹ INR, $ USD, € EUR, £ GBP, C$ CAD, A$ AUD, S$ SGD, د.إ AED and රු. LKR. Symbols are disambiguated for dollar currencies.

- Provider: [ExchangeRate-API open access](https://www.exchangerate-api.com/docs/free). No API key or paid account required.
- Endpoint: `GET https://open.er-api.com/v6/latest/INR`. Rates update daily, not tick-by-tick. Conversions calculate instantly.
- The browser caches rates until the provider's next update and checks hourly while open. Automatic updates apply to the saved display currency and billing forms. Manual overrides remain available; if the provider is unreachable, use a saved or manual rate.
- Default currency, rate and automatic/manual preference persist in browser storage. Posted transactions retain their original rate; historical ledger values are not rewritten. INR remains the underlying accounting currency.
- [Rates By Exchange Rate API](https://www.exchangerate-api.com). Rates are indicative, not guaranteed bank settlement prices.
