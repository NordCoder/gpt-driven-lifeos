# Frontend quality baseline

The active React application lives under `lifeos/ui/`. Use Node 24, esbuild and the existing runtime contracts.

## Local checks

The manifest and lockfile include the quality tools. After a fresh checkout, install the locked versions with `npm ci --ignore-scripts`. Keep dependency changes and the lockfile in the same commit.

Start with the checks for the changed module. Run the consolidated local gate before a normal push.

```sh
npm run format
npm run quality:check
npm test
npm run build
npm run validate
```

`quality:check` runs ESLint with zero warnings, Prettier in check mode and TypeScript. The strict `checkJs` and TypeScript scope is `lifeos/ui/shared/api/` as specified by [tsconfig.api.json](../../tsconfig.api.json). It covers transport, pagination, mutation receipts and contracts. Other React modules rely on lint, unit tests and browser acceptance.

For browser testing, install [the pinned Playwright version](../../scripts/requirements-browser.txt) and matching Chromium and WebKit binaries in a Python environment. Run `npm run test:browser` and the relevant standalone suites from [CI](../../.github/workflows/ci.yml). CI uses Ubuntu 24.04, Python 3.12 and Node 24. Regenerate the UI with `npm run generate:ui` after source edits before running a browser suite directly. `npm test` regenerates it automatically. Keep generated assets and `dist/` out of commits. Local validation and the CI workflow do not publish the Site.

## Rules

- Use two spaces, LF, single quotes for JavaScript, a preferred width of 100 columns and trailing commas.
- Fix unused values and hook dependencies at the source. Review what an effect synchronizes and when it should clean up. Keep stateful child components at module scope so their identity survives parent renders.
- Give list items stable keys. Check mutation retries, stale responses, unmount and error paths with controlled requests. Keep assertions tied to observable state and record identity.
- Format active UI source and the shared modules in domain subdirectories. Keep domain imports free of UI dependencies. The formatter excludes generated assets, font binaries, historical docs and synthetic attachment fixtures. Commit mechanical formatting separately.
- Group components by feature and responsibility. Keep the shell and navigation in `lifeos/ui/app`, record creation in `features/record-editor` and reusable primitives in `shared/ui`. Prefer direct module imports in tests.
- Use adjacent CSS Modules and semantic theme tokens for new isolated UI styles. Follow the [design system](design-system.md) when migrating compatibility styles.

## Regression contracts for schema and browser acceptance

- Use the explicit public-kind manifest in `lifeos/test-system-kinds.mjs` as the one expected compatibility set. Compare names, not counts, in source, web and MCP/Worker acceptance. A domain-specific test must not assert the total number of unrelated record kinds.
- Native select controls with dynamic options need an explicit accessible name, independent of option text; use an associated label or aria-labelledby that names only the label text. Verify the accessible role and name, then select the actual option value.
- Record rows identify the record by immutable ID. Document titles are display names and need not be unique. Scope menu and navigation locators to the row before using exact accessible names. Check actual backend identities and receipts for duplicate-creation tests rather than counting buttons with substring-matched names.
- Before a normal push, run the locked formatter and quality gate (`npm run format`, `npm run quality:check`), then the applicable tests. Keep formatter-only changes separate. If the editor environment cannot run the locked tools, use CI's exact formatter diff and report that the local gate is unverified; never approximate the formatter or bypass its checks.
