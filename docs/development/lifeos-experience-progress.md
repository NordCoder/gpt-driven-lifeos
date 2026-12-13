# LifeOS experience handoff

Branch feature/lifeos-experience-v2. Base 18bf920. Last code commit ab8aa17. Use git rev-parse HEAD for the exact checkout. Production and main are unchanged. No hosted R2 binding. Migration 0007 has only been exercised locally.

| Backlog ID suffix | Implementation | Commits |
| --- | --- | --- |
| 2ca09e, 2698f5, 260644, ff3e72, fb6ae2 | Favorites in menus, calendar scrollbar, accents, subtree and disclosure styling | da74f5a, 258a2fc, 612202e |
| 198c91, 8be9f6, 88d8c1 | Area, project and secondary directories, study, archive and history | 1ba976f, 788a2be, b311db1, ab8aa17 |
| 027433 | Continuous Week drag, interruption and release | e2c4562 |
| 6ea1fb | Subtree moves, guarded sibling ranks, touch drag | df3ed40, 12b241c |
| 4fc1cf | Partial. Pending rows and immediate inline continuation. Modal dismissal still awaits receipt | 73ffd8e |
| 5df928, dd263d, 854436 | Markdown, journal, folder and tag filters, task references and project/area notes | c9ed17e, a09e0b6 |
| 194a77, a8b0b6, 1d099a, f09280 | D1 reservations, local R2 adapter, four record types and owner-only UI | 45a6d16, daf289a, 029e0e1, 0eecea1 |
| 679ef7, 9cbaca, 0649c7 | Browse Habit tracker, effective schedules and counts | c3c6ce5 |

CI 49045612375 succeeded on a09e0b6. The subsequent local suite passed quality, 634 tests, build, validation including four Worker suites, Chromium, mobile, WebKit, spinner, stages III–V, habits and attachments before the secondary directory expansion. Check the latest exact SHA with gh run list and gh run view. Browser tests emulate phones. No physical iPhone test.

Next steps are to finish modal task submission with an app-level retry queue, verify native gestures on a physical iPhone and review storage lifecycle before any separately authorized R2 activation. See knowledge.md, attachments.md and habits.md for limits. Hierarchy moves require a complete manual-order view and have a 50-record transaction limit. Hold a task title on touch and drop on the right third to nest. Drop on the leading part to insert before a sibling.
