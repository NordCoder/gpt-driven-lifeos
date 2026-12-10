# Inbox header and menu — UX iteration

- Inbox sort moves to Header → Inbox options → Sorting. The five existing sort values are unchanged. App owns an in-memory preference for the session; reload defaults to manual. Other routes still use their original controls. No task/section writes on sort.
- The Inbox mobile header has filter and ellipsis; Refresh workspace moves into that menu. Desktop retains its existing Add record control. The ellipsis shows the existing spinner while refreshing.
- ActionMenu extends its existing portal/Popover API fallback with opt-in system styling, nested action arrays, single-selection indicators, detail labels, optional icons and separators. Submenus replace the same anchored panel; Escape/Left backs out a level, outside click closes, selection restores trigger focus. Existing flat menu callers and selectors remain compatible.
- Native iOS select UI cannot implement arbitrary nested application actions. This is a themed browser menu, not a claim of native iOS rendering. No third-party dependency, migration, production update or global menu migration.
- Acceptance tests cover actual Inbox sort, selected state, back, Escape, keyboard focus, touch, 320/390px widths, record equality before/after, screenshots, and regressions through existing pipeline. Physical iPhone remains separate.
