# Unslop design review

The review uses Damir Sokolovsky’s Unslop skill (CC BY 4.0). See the initial audit in `.planning/codebase/CONVENTIONS.md`. The approved direction is quiet, precise investigation on graphite surfaces. A thin gutter connects source evidence to a cautious finding. A labeled example in `apps/web/src/pages/Home.tsx` illustrates an environment variable error using text and icons. It makes no live API claims. No generated images were used.

## Passes

1. Use 4px increments throughout shared page spacing and separate groups with 16–32px gaps.
2. Reserve lime for primary actions and keyboard focus. Use neutral surfaces and pale red for explicit errors.
3. Apply 16px Lucide icons with a 1.5 stroke in navigation and evidence.
4. Describe the build problem directly, separate “Sign in” and “Create account”, and present configuration errors instead of a blank screen.
5. Use system sans with Inter first and monospace for technical values. Apply tabular figures to project counts.
6. Give half of the desktop hero to the evidence example. Stack text and preview on mobile. Wrap the app navigation on narrow screens.
7. Use 8px controls, 16px panels, clear keyboard outlines, and distinct table hover and focus states.
8. Link the GitHub change and Vercel build error to the suggested check. Use API status in the app and never infer a verified integration from stored credentials.
9. Restrict transitions to short color feedback. No loops or layout animations.

## Checks

- Compared baseline screenshots and updated Chromium renders. At 1280px and 375px, home, login and dashboard had no horizontal document overflow or uncaught page errors in the unconfigured environment. Login and dashboard showed configuration guidance.
- On both widths against the production preview, keyboard Tab reached the wordmark, Sign in and Create account in order with solid focus outlines. Enter opened the guarded registration route.
- Frontend Vitest passed 7 tests. TypeScript, ESLint and Vite production build passed. Initial single JavaScript bundle exceeded 500 kB. Splitting the authenticated routes produced two roughly 267 kB chunks without a warning.
- These observations cover public pages and the missing-configuration state. Authenticated workflows require the isolated end-to-end stack. No conclusion about live provider credentials follows from this design check.
