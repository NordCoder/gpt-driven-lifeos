# Task lists and reminders

Open `/lifeos/#reminders` or `/lifeos/#shopping`. Both links resolve to standard Area routes. The two fixed identities and first-write arguments live in `lifeos/domain/task-lists.mjs`. An existing Area with the same title stays separate. Navigation only reads data. The task destination picker includes Inbox, Reminders and Shopping list before any backing Area exists. An explicit move replaces the previous project, area and subject by default and clears incompatible sections. The first task, move or section creates its backing Area if needed, using an idempotent request shared by concurrent writers. The Area and item have separate receipts, so a failed item write can leave an empty Area. Existing section scope, revision, archive, undo, recurrence and task visibility rules still apply. The private owner can restore an archived Area through Archive.

## Habits

Today includes active habits planned for the selected day. Set a reminder time in the habit editor to use the same notification preference as Reminders. The saved time zone stays fixed until the time is changed. Days without a planned repetition and completed daily targets are skipped. A repeated local time fires once, and a nonexistent local time is skipped.

## Delivery

Enable notifications inside Reminders on each device. Set both a scheduled date and a time. A deadline alone or a date without a time produces no alert. Shopping list items have no special scheduling behavior.

The browser checks the server clock and next eligible time. With local notifications enabled it rechecks on wake, on task or habit changes and at most five minutes after the last successful check while running. The browser may suspend the app. A short catch-up window covers delays up to 15 minutes. A single generic alert covers simultaneous reminders. Opening the alert targets Reminders. Browser preferences contain only the mode and a timestamp.

With background delivery enabled, a platform timer invokes the Worker. Until a recent tick is confirmed, new devices can opt into foreground alerts only. If the timer stops, the Reminders page warns subscribed devices. Disabling and re-enabling notifications switches them to local delivery while the timer is unavailable. Eligible routines share the timer with active timed tasks in the active Reminders Area. D1 stores an owner hash, device identifier, encrypted endpoint and last claimed due time for up to 16 subscriptions. The encryption key is derived from the private VAPID key. Keep it stable. Key rotation requires retiring old subscriptions and enrolling devices again.

The HTTP operations `reminder_status`, `reminder_subscribe` and `reminder_unsubscribe` require the existing private web identity and origin checks. A browser reconciles a lost subscription response using its current endpoint. The Worker accepts only approved HTTPS provider hosts, sends an empty signed push and never follows redirects. Following [Apple’s Web Push guidance](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers), the Worker reuses one Apple VAPID authorization for an hour. It stores that short-lived value encrypted in the scheduler row and keeps other push origins separate. The service worker has no fetch handler. Notifications contain no task title or document text.

D1 atomically claims each device and due instant before sending. HTTP 404 and 410 retire an expired endpoint. HTTP 429 and server failures release the claim for a later tick within the catch-up window. A lost provider response leaves the claim in place and may result in a missed notification.

## Acceptance

- `npm test` exercises list isolation, the Week cache, signed push, competing ticks, retry and provider boundaries.
- `npm run build` then `npm run validate` uses local workerd, a disposable D1, an ephemeral key and a synthetic provider. Two scheduled ticks must produce exactly one request.
- `python scripts/run-browser-tests.py` checks the foreground notification, subscription response loss and an injected Chromium push with the app closed. See [deployment prerequisites](../deployment/README.md#background-reminders) for the separate real-device check.
