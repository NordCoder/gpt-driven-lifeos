# Smart Quick Add — release acceptance

Baseline for this checkpoint: 8f0b6c9. CI 48414089832 passed every runtime check, including Chromium desktop/mobile, WebKit mobile, broad acceptance, build and Worker runtime. Quality passed lint and typecheck, but Prettier reported two hunks in temporal-draft.mjs. The candidate must rerun the entire pipeline; this is not a pass report for the new commit.

## Implemented command policy

- RU/EN dates, times, braced deadlines, relative and extended civil-calendar expressions.
- Structured repeating schedules, fixed anchor or completion-relative, atomic Core completion and Undo, legacy recurrence unchanged.
- p1–p4, %labels, existing @status/known label, duration and same-day explicit time range. Estimates use the existing estimate_minutes field. The range is accepted as one expression; no independent calendar event or implicit deadline.
- #project:Name and /Section (quote multiword names) against available exact active records. Bare # remains historical label syntax where previously enabled. This deliberately differs from Todoist. An unresolved project cannot silently reinterpret its section against the old scope. Existing escaped text is retained verbatim, including the backslash; literal titles are not reparsed on edit.
- Desktop metadata naturally wraps; mobile preserves details and labels groups. Duration displays compactly in shared task metadata.

## Verification

The 124 original scenario IDs are now executable across C1/C2 (smart-quick-add.test.mjs), C3 (recurrence.test.mjs), C4 (smart-quick-add-commands.test.mjs). C4 scenarios 116–119 intentionally use the final explicit project and literal-escape policy instead of the earlier proposed compatibility switch. Additional tests cover paths, destination conflicts, exact spans, date/time gaps and folds, manual conflicts and atomic recurrence. Browser tests cover create/reopen, edit and clear recurrence, exact replay, completion and Undo, scope, duration and responsive geometry.

## Deliberate limits

Not full Todoist parity: no reminders, assignees, annual date lists, every N business days, mixed per-day times, overnight ranges or arbitrary natural-language understanding. Date order is DMY in the current editor; weekday/day-part defaults are deterministic. No automatic migration of legacy repeat strings. Suggestions use records loaded in the editor; duplicate or missing matches in that catalog require explicit selection. Physical iPhone verification and production deployment are separate gates. No merge or deploy from this branch.

This checkpoint uses no new dependencies or D1 table migration. It does not modify Telegram or add public MCP tools.
