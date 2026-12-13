# Habits in LifeOS

## Evidence and design choices

[Lally et al.](https://doi.org/10.1002/ejsp.674) found substantial individual differences in automaticity and little effect of one missed opportunity. Repeat a small action in a stable context. The tracker shows planned opportunities through today and preserves progress across gaps. There is no prescribed number of days or reset penalty.

[Gollwitzer and Sheeran](https://doi.org/10.1016/S0065-2601%2806%2938002-1) studied implementation intentions. The optional cue lets the owner tie an action to an event or setting, for example “After breakfast at the kitchen table”. Changing the environment to make that cue visible is a practical suggestion.

[Woolley and Fishbach](https://doi.org/10.1177/0146167216676480) linked immediate rewards to persistence. A check mark and count are feedback. Their effect on adherence here remains untested. Atomic Habits is a popular design reference. The research does not establish that a specific animation, streak counter or color improves habit formation.

## Persistence

A Routine opts into tracking with data.habit. Existing routines remain valid. No tasks are generated. The schedule uses Monday-first weekday bits, positive integer targets and effective local dates. Target 1 is binary. Each month stores counts indexed by day minus one. Missing entries mean zero. A new schedule applies today, retaining prior dates. Multiple edits today replace today's rule. Archive and restore use the existing record operations.

The current slice uses the device calendar. Travel can change today. A paused habit is read-only and the denominator still follows its schedule. A day's count is reversible. An update carries the Routine revision and a mutation key. A lost response retains the original request in the app session. Refresh on conflict before entering another count.

The existing 16 KiB record limit includes cue, rules, descriptions and monthly arrays. Never discard history to fit. Before long histories approach this limit, move months to dedicated rows keyed by habit ID and calendar month with separate revisions and an atomic migration. The current schedule supports up to 120 changes. Further work includes explicit pause periods, named time zones, units and export.
