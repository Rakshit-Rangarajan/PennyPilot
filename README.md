# PennyPilot

A personal INR ledger with accounts, transfers, monthly cash flow, category budgets, and CSV statement reconciliation. React, FastAPI and SQLite run together in one container.

~~~sh
podman build -t pennypilot .
podman run --rm -p 127.0.0.1:8091:8080 -v pennypilot-data:/app/data pennypilot
~~~

Open http://localhost:8091. This is a single-user local app. The named volume keeps records between runs. A negative opening balance represents money owed on a credit card.

Create an account, then record income, expenses or transfers. Transfers affect both account balances and are excluded from spending totals. For imports, map an ISO date, merchant and signed decimal amount (expenses negative). An optional category column can supply spending categories. Preview before importing. Matching date, merchant, amount and account are compared against existing entries, preserving repeated purchases in the same statement. The ledger exports the filtered rows.
