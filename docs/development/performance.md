# UX 2.1 performance acceptance

Run the browser suite using the locked Node dependencies and Chromium setup described in the deployment documentation. The runner executes a read-only performance probe against the local synthetic fixture before the mutating UI smoke test.

The probe writes `test-results/browser/performance.json` and prints the same report to the CI log:

- Cold browser navigation to visible Overview and to confirmed navigation catalog.
- Today navigation, cached Overview paint, and subsequent background refresh completion.
- Request counts by API operation and record kind, plus observed request timings.
- Deterministic acceptance: cached Overview stays visible while its Task read is intercepted; no fresh schema or catalog-only collection reads are issued on two immediate route transitions.

These are local browser measurements, not Cloudflare production cold-start measurements. The browser request interception itself adds overhead; elapsed times are diagnostic rather than pass/fail latency thresholds. No real user data, URLs containing record identifiers, or response contents are recorded. The current critical path still includes schema and Section reads on initial load; Section reads continue on route changes to preserve fresh section membership. Production latency requires a separate authorized measurement at the actual Site, with browser request timing and Worker/D1 observations if available. No server timings are inferred from the local fixture.
