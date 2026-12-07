# Frontend quality baseline

Scope: active React UI under lifeos/ui/. Keep Node 24, esbuild and the existing runtime contracts.

## Tool bootstrap (completed)

The refactor environment could not resolve the npm registry and runs Node 22. The formatter and linter configuration is committed, but their packages and transitive lockfile entries are deliberately not fabricated. On a network-enabled Node 24 machine:

```sh
npm run quality:setup
npm run format
npm run lint
npm run format:check
npm run typecheck
```

Commit the resulting package.json and package-lock.json together; commit mechanical formatting separately. Do not mix it with application changes. After the lockfile is updated, normal setup remains npm ci --ignore-scripts. Do not make quality:setup a build lifecycle hook.

## Rules

- Two spaces, LF, single quotes for JS, 100-column preferred width, trailing commas.
- JSX and React Hooks checked by ESLint. Undefined identifiers and invalid hook placement are errors.
- Existing unused values and exhaustive-deps diagnostics start as warnings. Review the warnings by ownership; do not blindly add effect dependencies or suppress findings. Promote them to errors with the final lint cleanup.
- Format active UI source only; generated assets, font binaries, historical docs and synthetic attachment fixtures are excluded.
- Components should be organized by feature and responsibility. Prefer direct module imports in tests over evaluating source strings.
- The initial shell and navigation modules live in lifeos/ui/app; record-creation context in features/record-editor; reusable primitives in shared/ui. The existing top-level entry stays in place until the build migration.

Full acceptance is tracked in GitHub Actions. The owner requested consolidated verification at the end of the refactor.

The first strict TypeScript/checkJs scope is `tsconfig.api.json` (browser API contracts, client and pagination only). Expand it as modules migrate; it is not a claim that the entire React app is type checked.

New isolated UI styles use adjacent CSS Modules and semantic theme tokens; see [design-system.md](design-system.md). Migrate compatibility styles along with page/component extraction.

## CI bootstrap for the refactor branch

Pushes to `refactor/lifeos-architecture` now trigger CI. While quality dependencies are missing, the isolated quality job installs the exact requested versions, runs formatting, and publishes the manifest, lockfile and formatting changes as the `quality-bootstrap` artifact. It runs lint and type checking but deliberately fails the final gate until those files are reviewed and committed. CI cannot write to the repository or deploy; the normal main/PR acceptance path requires committed quality dependencies. Runtime/build/browser checks run independently where prerequisites permit so early failures do not hide unrelated diagnostics.

## First CI result (2026-12-07)

Run 47841513946: 176/176 tests, production build and all four Worker runtime suites passed. Typecheck passed for the API scope. ESLint reported five warnings. Browser tooling failed because ubuntu-latest resolved to Ubuntu 26.04, unsupported by Playwright 1.56. Pin Ubuntu 24.04. A one-time branch-guarded job applies the reviewed SHA-256-pinned dependency and formatting patches, then resolves the warnings. The ordinary runtime and quality jobs stay read-only and check the resulting commit. The one-time job successfully committed dependency and formatting changes, and was removed. All ongoing jobs use read-only permissions.
