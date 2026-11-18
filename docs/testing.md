---
title: Testing
type: testing
created: 2026-11-18
updated: 2026-11-18
status: active
confidence: medium
tags: [testing, vitest, jsdom, live-tests]
sources:
  - package.json
  - vitest.config.ts
  - vitest.live.config.ts
  - tsconfig.json
  - tests/server.test.ts
  - tests/db.test.ts
  - tests/app.test.tsx
  - tests/i18n.test.ts
  - tests/branding.test.ts
  - tests/live/helpers.ts
  - tests/live/ohmy.live.test.ts
---

# Testing

Unit and component tests run in Vitest with `jsdom` (excluding `tests/live/**`), TypeScript checks run via `tsc --noEmit`, and opt-in read-only integration tests under `tests/live/` target real OhMySEO and Google Sheets accounts.

## Running Checks

```bash
npm test              # vitest run (unit + React UI tests, excludes tests/live/**)
npm run typecheck     # tsc --noEmit (strict TypeScript check)
npx vitest run --config vitest.live.config.ts   # live read-only checks (requires env vars)
```

- `vitest.config.ts:5-8` sets `environment: "jsdom"`, resolves `@` to the repo root, and excludes `tests/live/**`.
- `vitest.live.config.ts:5-10` runs `tests/live/**/*.live.test.ts` in `environment: "node"` with `testTimeout: 1_500_000` (25 min) and `hookTimeout: 120_000` (2 min).
- `tsconfig.json:26-44` includes core source files, `components`, `lib`, `hooks`, and `tests`.

## What the Suites Cover

- **Server, RPC, CLI, and scheduling**: `tests/server.test.ts`, `tests/runner.test.ts`, `tests/slots.test.ts`, `tests/ledger.test.ts`, `tests/jobscript.test.ts`, `tests/host.test.ts`, `tests/import.test.ts`, `tests/model.test.ts`, `tests/passport.test.ts`, `tests/secrets.test.ts`.
- **Database and history**: `tests/db.test.ts` (idempotent migrations, `change_history`, `bid_state`, `cache` expiry), `tests/history.test.ts` (write-through proxy, baseline/incremental sync, echo suppression, keyset pagination).
- **Direct transports and OAuth**: `tests/direct.test.ts`, `tests/ohmyseo.test.ts`, `tests/yandex-oauth.test.ts`, `tests/report-wait.test.ts`.
- **Pipeline, judge, SERP, negatives, placements**: `tests/pipeline.test.ts`, `tests/judge.test.ts`, `tests/judge-decision.test.ts`, `tests/serp.test.ts`, `tests/negatives.test.ts`, `tests/library.test.ts`, `tests/library-fixes.test.ts`, `tests/apply-negatives.test.ts`, `tests/review.test.ts`, `tests/placements.test.ts`.
- **Analytics, bids, growth, and sheets**: `tests/analytics.test.ts`, `tests/bids.test.ts`, `tests/keyword-growth.test.ts`, `tests/sheets.test.ts`, `tests/stats-sheet.test.ts`, `tests/weekly-tree.test.ts`.
- **UI, localization, and branding**: `tests/app.test.tsx`, `tests/accounts-ui.test.tsx`, `tests/nav.test.tsx`, `tests/panel.test.ts`, `tests/i18n.test.ts`, `tests/branding.test.ts`.
- **Live read-only checks (`tests/live/`)**: `analytics.live.test.ts`, `bids.live.test.ts`, `history.live.test.ts`, `keyword-growth.live.test.ts`, `ohmy.live.test.ts`, `report-wait.live.test.ts`, `stats-sheet.live.test.ts`, `weekly-tree.live.test.ts`.

## Test Patterns and Safety Guards

- **In-memory SQLite**: database and history tests open `new Database(":memory:")` and call `applyMigrations(db)` (`tests/db.test.ts:16-20`, `tests/server.test.ts:10,33-35`).
- **Fake BB host (`fakeBb`)**: `tests/server.test.ts:8-87` mocks `kv`, `database`, `settings`, `sdk.plugins.callRpc`, `http`, `realtime`, `hosts`, `rpc`, `cli`, and `background`.
- **UI SDK mocking**: React tests mock `@get-bb/plugin-sdk/app` (`definePluginApp`, `useRpc`, `useRealtime`, `experimental_usePluginId`, `experimental_copyToClipboard`) and render via `@testing-library/react` (`tests/app.test.tsx:9-26`).
- **Live read-only guard**: `liveGuard` in `tests/live/helpers.ts:13-25` wraps `DirectTransport` and rejects any `call(service, method, ...)` where `method !== "get" && service !== "changes"` before any network request is sent (`tests/live/ohmy.live.test.ts:52-73`).

## Adding a Test

1. Place unit or component tests in `tests/<feature>.test.ts` (or `.tsx` for React tests); `vitest.config.ts` picks them up automatically.
2. Inject fake `fetch`, `sleep`, `now`, `CachePort`, or `Database(":memory:")` into `*Deps` or factory functions rather than hitting live endpoints (`tests/db.test.ts:16-20`, `tests/server.test.ts:8-87`).
3. When adding UI copy keys to `i18n.ts`, add matching translations to both `en` and `ru` so `tests/i18n.test.ts:11-13` passes.
4. For live read-only verification under `tests/live/<name>.live.test.ts`, use `liveDirect()` (which enforces `liveGuard`) and `liveSheets()` (`tests/live/helpers.ts:32-43,99-117`), and provide `OHMY_SEO_MCP_AUTH`, `DIRECT_QUERIES_LIVE_ACCOUNT`, `DIRECT_QUERIES_LIVE_SHEET_ID`, `GOOGLE_SHEETS_CLIENT_ID`, `GOOGLE_SHEETS_CLIENT_SECRET`, and `GOOGLE_SHEETS_REFRESH_TOKEN`.

<!-- lane-pilot:backlinks -->
## Referenced by

- [Direct Queries — Overview](overview.md)
