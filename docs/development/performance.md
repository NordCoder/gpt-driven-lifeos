# UX 2.1 performance acceptance

Run the browser suite using the locked Node dependencies and Chromium setup described in the deployment documentation. The runner executes a read-only performance probe against the local synthetic fixture before the mutating UI smoke test.

The probe writes `test-results/browser/performance.json` and prints the same report to the CI log:

- Cold browser navigation to visible Overview and to confirmed navigation catalog.
- Today navigation, cached Overview paint, and subsequent background refresh completion.
- Request counts by API operation and record kind, plus observed request timings.
- Deterministic acceptance: cached Overview stays visible while its Task read is intercepted; no fresh schema or catalog-only collection reads are issued on two immediate route transitions.

These are local browser measurements, not Cloudflare production cold-start measurements. The browser request interception itself adds overhead; elapsed times are diagnostic rather than pass/fail latency thresholds. No real user data, URLs containing record identifiers, or response contents are recorded. The current critical path still includes schema and Section reads on initial load; Section reads continue on route changes to preserve fresh section membership. Production latency requires a separate authorized measurement at the actual Site, with browser request timing and Worker/D1 observations if available. No server timings are inferred from the local fixture.

## Warm primary views

After the foreground route is usable, preload only missing unscoped Task, Event, Area and Project sources. The navigation catalog also seeds Area and Project; no request is issued for each individual workspace. Inbox, Today and Week share the task source. Week needs no additional preload request. The list browser test pauses the Week refresh and checks that confirmed tasks are already visible. First entry into a warm route installs its confirmed snapshot immediately and refreshes in the background. Today may show tasks before Events finish; unavailable Events are labelled rather than treated as an empty calendar. Confirmed mutation receipts patch warm sources and invalidate in-flight generations. Unknown or unscoped changes invalidate the cache instead. All snapshots are bounded by the existing pagination contract and kept in the current app mount only.

The browser probe also holds the Event response on the first Today visit and verifies that the task view is rendered before release. There is no production latency claim.

## Task inspector

The owner web client can request `list` with `kind: "Task"`, `full: true` and
`task_context_id`. Each page is scoped to the active task, its active parent
and its direct active children. The join runs before the usual ID cursor and
page size limits. A missing, non-task or archived anchor yields an empty list.
The only optional parameters in this mode are `cursor` and `limit`.
The parent picker uses a separate web filter, `exact_task_scope: true`, on a full Task list.
An omitted project, area or subject selects tasks without that link. Supplied links retain
the normal ID checks. The picker reads all eligible pages so it can exclude descendants
and filter titles locally. Ordinary lists and MCP inputs retain their original semantics.
