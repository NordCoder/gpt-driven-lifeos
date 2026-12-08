# UX 2.4 — physical-device acceptance

This checklist covers the remaining Stage I gaps that browser automation cannot establish: SHEET-006 (P0) and native IME in SHEET-009 (P1). It does not replace the Chromium and Playwright WebKit suites, and is not a claim that physical-device acceptance has passed.

## Preconditions

- Use an owner-authorized isolated test instance of the exact candidate commit with synthetic workspace records. Do not expose the synthetic-identity fixture to a public network or deploy to the existing production Site merely to run this checklist.
- Record candidate commit, device model, OS version, Safari/browser version, viewport orientation, keyboard language, text size/display zoom, and whether Safari is in browser or standalone mode.
- Prepare an empty project, a named section, a task in that section, and a collection with enough fields to scroll. Capture their IDs and revisions from Core before the test.
- On actual iOS use the native software keyboard, not a hardware keyboard or Playwright. For native desktop IME use a system input method with a real composition session (e.g. Japanese Pinyin or Kana/Kanji conversion).

## SHEET-006: physical iOS (P0)

| Case | Action | Expected result |
| --- | --- | --- |
| IOS-01 | From Inbox, tap the global plus; open Project. Tap Title to show the keyboard. | Correct editor; focused text visible; no content beneath keyboard or clipped by safe area. |
| IOS-02 | Enter title; expand details, scroll to last field, then reach Create and Cancel with keyboard open and dismissed. | Fields and both actions reachable; no horizontal page scroll; background stays inaccessible while modal is open. |
| IOS-03 | Cancel Project; reopen and check title. | Generic draft discarded; no Core mutation; no leftover inert state or body scroll lock. |
| IOS-04 | Open Task; enter title, open Description, enter multiline text. Scroll to Add task while the keyboard is visible. | All text preserved; Save and Close reachable; keyboard does not trap the form. |
| IOS-05 | Rotate device portrait → landscape → portrait with a filled task and open options. Show/hide keyboard again. | No lost draft, duplicate editor, orphaned popover, clipped button or inaccessible background. |
| IOS-06 | Close task, reopen in same scope, then create once. Refresh and read Core. | Task draft restored; one record with intended scope and fields; no duplicate mutation. |
| IOS-07 | Scroll project section to viewport edge, open section actions, rename, save. Refresh and read Core. | Rename is adjacent to section, menu usable, original section ID and task membership retained. |
| IOS-08 | Repeat IOS-01/04 with Safari address bar expanded and collapsed, and at least one device with a home-indicator safe area. | No inaccessible title, fields or footer; close control reachable; background scroll restored after dismissal. |

## SHEET-009: actual IME (P1)

For each of Task title, Project title, Task label and multiline Description:

1. Start composition in a native IME; enter a candidate and press the platform's conversion/confirmation key.
2. Verify that composition commits text only, not a record, and that arrow navigation does not select an unrelated command.
3. For single-line task/title fields, use the deliberate save control after composition ends. For labels, explicitly accept the completed label; for Description, Enter inserts a newline.
4. Check the Core request count and persisted content. Canceling a generic draft must send zero mutations. A deliberate save must send one logical mutation.
5. Repeat with Escape during composition; the IME may consume it, but the editor must not lose the draft. Test an ordinary Escape/close after composition ends separately.

## Result record

| Case | Device/browser/commit | PASS / FAIL / BLOCKED | Evidence | Core before/after |
| --- | --- | --- | --- | --- |
| IOS-01…08 | Not executed | BLOCKED | Physical device unavailable | Not executed |
| Native IME | Not executed | BLOCKED | Native input unavailable | Not executed |

A screenshot alone is insufficient for a write. Record the observed behavior, Core receipt/revision, and any duplicate or unexpected request. Redact personal content. Mark SHEET-006 or SHEET-009 Pass only after their actual checks succeed; otherwise retain Partial/Pending in the registry. Stage II may be considered separately only by explicit owner decision, without converting these limitations into Pass.
