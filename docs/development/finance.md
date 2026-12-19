# Personal transaction history

Finance → Import opens a preview. The global view saves unscoped operations. Import from a finance area to attach the selected operations to that area. History includes actual income and expenses, including manual entries. Recurring plans and debts do not post money automatically. Both local and bank history group entries by day, newest first. Only local entries open an editor. The overview keeps subtotals separate by currency. An expanded group hides its summary when each currency has just one entry.

## Estimated Balance

Overview contains recurring plans and debts. Add one-off expenses and income in History. The balance above both views is an editable snapshot. Transactions never change it automatically.

A scheduled agent can use the existing LifeOS MCP tools. Use \`lifeos_list\` with \`kind=Metric\`, \`query=Estimated Balance\`, \`include_archived=true\` and \`full=true\`. Follow cursors. Match the exact title, no project, and the intended area ID (null for the global view). The global list can also include area records. Use a three-letter uppercase currency in \`data.unit\`, the signed amount in **major units** in \`data.value\` (e.g. 123.45 RUB), and the as-of date in \`data.date\`. This is a Metric, separate from transaction amounts stored as integer minor units.

Update one active match by ID with its current \`expected_revision\` and a fresh mutation key. On a conflict, reread and reconcile any manual change. Stop on duplicates or incomplete reads. For first creation use \`balance_global\` or \`balance_<area_id>\` as the mutation key. After archival, use \`balance_<last_archived_metric_id>\`. Retry uncertain writes with the exact same request. No schedule is installed by the UI.

## Statements

The Sberbank, Alfa-Bank, BSPB and Other CSV options use the same column reader. The choice separates identifiers across banks. These are generic statement profiles. A bank may require conversion to CSV first. No bank-specific export has been verified against a personal account.

Use UTF-8 or Windows-1251 and semicolon, comma or tab separators. For example, a synthetic statement could contain

```csv
Дата операции;Описание;Сумма;Валюта;ID
16.12.2026;Пример;-150,50;RUB;demo-1
```

Negative amounts are expenses. Positive amounts are income. Separate debit and credit columns also work. A missing currency defaults to RUB. Check the preview for transfers, reversed signs and possible duplicates. The file stays in browser memory. Only the selected records and hashed mutation keys are sent to LifeOS. Limits are 2 MiB per file and 500 accepted rows per preview.

## Optional Zenmoney provider

There is no direct bank login in LifeOS. [Bank of Russia Open APIs](https://www.cbr.ru/fintech/api/) describe consent-based exchange between participants. Access to all three personal accounts through a single public developer API has not been established.

The owner must first verify bank support in their own Zenmoney account. The existing private Site can optionally use an owner-authorized [Zenmoney OAuth token](https://github.com/zenmoney/ZenPlugins/wiki/ZenMoney-API) as a server secret named `LIFEOS_ZENMONEY_TOKEN`. Never enter the token in LifeOS, chat or the repository. No token is provisioned by this change. Revoking the token and removing the secret disables access.

Only the web owner can initiate a preview. Each request fetches an initial [diff](https://github.com/zenmoney/ZenPlugins/wiki/ZenMoney-API#diff) without sending any mutations or local records. The server receives the full response, capped at 8 MiB and 15 seconds, filters the date range locally and discards the raw payload. A shorter period helps with the 500-row preview limit but cannot reduce the full response size. Transfers with both sides populated, deleted entries and holds are excluded. There is no background polling, token renewal or write-back.

## Reconciliation

Review before confirming. Repeated imports use the standard create receipt keyed by source and transaction ID. For missing IDs the fallback combines day, direction, currency, amount, description and occurrence number. Identical transactions across accounts can be ambiguous. Prefer unique IDs. Switching providers, changing the statement format or an incomplete local history can hide duplicates. A reimport does not reconcile edits or deletions.

Each confirmed operation is atomic individually. A batch is sequential. After an interrupted import, retry in the open dialog resumes at the first unconfirmed row. If the dialog was closed, refresh history and preview the same statement again.

## Viewing connected accounts

With the server token configured, choose History → Banks on either a finance area or the global finance page. The first request covers the current month. Changing the date range or pressing Refresh reads the provider again. Search filters the current result locally. Closing the feed discards its in-memory rows. The feed covers all authorized accounts and cannot infer area membership. Only confirmed imports enter the editable LifeOS history or affect area totals. An unavailable provider leaves those entries intact.
