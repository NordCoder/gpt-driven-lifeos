# LifeOS design system

## Tokens

The exact pre-refactor dark palette is centralized in `lifeos/ui/shared/styles/tokens/`.

- `palette.css`: primitive color values, including alpha colors. These are compatibility values, not a recommended palette for new work.
- `theme.css`: semantic roles (canvas, surfaces, borders, text, accent, status and feature-specific roles).
- `spacing.css`: recurring spacing and radius scales.
- `typography.css`: UI font stack, sizes and weights.
- `elevation.css`: named shadow and stacking-level tokens.

Use semantic roles in new components. Add a semantic alias when a primitive has a meaningful UI role. Do not normalize distinct legacy colors until browser visual comparisons have been made. Component-specific geometry may remain local.

## Components and CSS

Shared `Button`, `IconButton`, `ButtonLink`, `EmptyState`, `LoadingState`, `ErrorState` and `Icon` are the initial UI kit. Existing variant selectors still work during migration. The native button default is type="button"; forms must request type="submit".

Use adjacent `*.module.css` files for new isolated component styles. Existing feature styles and ordered compatibility styles are composed by `scripts/lifeos-styles.mjs`; the exact rule order is intentionally preserved until individual pages are migrated. Compatibility files are not the target architecture. Delete superseded global selectors only after verifying all usages.

`scripts/lifeos-ui-build.mjs` compiles the React JS and CSS Modules together and appends the local CSS output to the ordered stylesheet. The public JS/CSS routes remain unchanged and no runtime style injection is needed.

## Acceptance

- Compare desktop/mobile reference pages and interactions to the pre-refactor baseline.
- Verify theme, focus rings, overflow, responsive breakpoints, state colors and popovers in a real browser.
- Verify JS and CSS bundle output, CSP, owner-only assets and generated-artifact freshness.
- Confirm computed study progress color is rgb(240, 203, 127). DOM tests cover the semantic class and a token-contract test covers the original resolved color.
- Migrate remaining global styles and expand primitives as pages are decomposed; do not treat the compatibility cascade as final.

The CSS token extraction statically checked the original rule order and resolved declaration values. No runtime, browser, formatter or lint execution was performed during this phase.
