---
title: Conventions
type: conventions
created: 2026-11-18
updated: 2026-11-18
status: active
confidence: high
tags: [conventions, typescript, react, css, i18n, zod]
sources:
  - package.json
  - tsconfig.json
  - vitest.config.ts
  - components.json
  - app.css
  - app.tsx
  - i18n.ts
  - model.ts
  - db.ts
  - server.ts
  - pipeline.ts
  - runner.ts
  - direct.ts
  - ohmyseo.ts
  - yandex-oauth.ts
  - judge.ts
  - serp.ts
  - secrets.ts
  - sheets.ts
  - bids.ts
  - keyword-growth.ts
  - stats-sheet.ts
  - weekly-tree.ts
  - review.ts
  - ledger.ts
  - components/analytics.tsx
  - components/ui/coarse-pointer-sizing.ts
  - lib/utils.ts
  - tests/i18n.test.ts
---

# Conventions

Flat ESM TypeScript modules with `.ts` import extensions, Zod schemas for persistence and RPC contracts, dependency-injected `*Deps` objects for jobs, `.dq-*` scoped CSS, and parity-tested `en`/`ru` localization.

## Layout and Module Naming

- **Flat root backend modules**: domain modules (`direct.ts`, `pipeline.ts`, `judge.ts`, `serp.ts`, `negatives.ts`, `library.ts`, `apply-negatives.ts`, `placements.ts`, `bids.ts`, `keyword-growth.ts`, `analytics.ts`, `stats-sheet.ts`, `weekly-tree.ts`, `history.ts`, `sheets.ts`, `db.ts`, `runner.ts`, `server.ts`, `host.ts`) sit at the repository root in kebab-case (`package.json:20-22`, `tsconfig.json:26-44`).
- **UI and utilities**: panel components live under `components/*.tsx`, shadcn/ui primitives under `components/ui/*.tsx` (`components.json:1-21`), and shared helpers in `lib/utils.ts:1-17`.
- **Plugin skills**: bundled agent skills live under `skills/<skill-name>/SKILL.md` (`skills/direct-panel/SKILL.md`, `skills/placement-filters/SKILL.md`, `skills/project-passport/SKILL.md`).

## TypeScript and Imports

- **Strict ESM with explicit `.ts` extensions**: `package.json:4` sets `"type": "module"` and `tsconfig.json:16-17` sets `"allowImportingTsExtensions": true` and `"verbatimModuleSyntax": true`; non-UI modules import siblings with `.ts` (`server.ts:5-66`).
- **Path alias for UI**: `tsconfig.json:20-24` and `vitest.config.ts:4` map `@/*` to `./*`, used by React components to import UI primitives (`app.tsx:6-16`).

## Data Validation and Naming

- **Zod schemas at boundaries**: persistence records (`projectSchema`, `pipelineSchema`, `settingsSchema`, `ledgerRowSchema`, `siteProfileSchema`) live in `model.ts:3-396`, and RPC input/output contracts live in `rpcContract` (`server.ts:141-257`).
- **SQL snake_case → TS camelCase**: SQLite tables in `db.ts:5-90` use `snake_case` columns (`access_token`, `since_impressions`), mapped to `camelCase` TypeScript objects (`accessToken`, `sinceImpressions`) by explicit row mappers (`db.ts:168-179,243-256,377-388`).

## Dependency Injection and Concurrency

- **`*Deps` ports**: job runners (`runPipeline`, `runBids`, `runKeywordGrowth`, `runStatsSheet`) and clients (`createJudge`, `createSerp`, `createSheetsClient`, `createDirectClient`, `createOhmyClient`, `createRunner`) accept `now`, `fetch`, `sleep`, `cache`, and API ports as plain arguments (`pipeline.ts:52-130`, `bids.ts:60-66`, `keyword-growth.ts:56-62`, `stats-sheet.ts:36-50`).
- **Serialized server state**: `server.ts:622-630` defines `serial(fn)` to chain KV and SQLite read-modify-write operations sequentially.

## Error Handling and Secret Masking

- **Inline `maskText`**: modules writing error strings to `LedgerRow.firstError` or UI state define a local `maskText` helper scrubbing `token|key|password|secret` assignments and `Bearer ...` headers (`runner.ts:59-62`, `pipeline.ts:39-42`, `bids.ts:41-44`, `keyword-growth.ts:28-31`, `stats-sheet.ts:54-57`, `weekly-tree.ts:56-59`, `components/analytics.tsx:35-38`).
- **Typed domain errors**: external boundary failures throw dedicated `Error` subclasses (`DirectApiError`, `DirectItemRejected` in `direct.ts:100-122`; `OhmyError` in `ohmyseo.ts:8-16`; `YandexOAuthError` in `yandex-oauth.ts:18-28`; `MissingSecret` in `secrets.ts:33-45`; `JevUnavailable`, `JevRejected` in `judge.ts:95-107`; `XmlStockError` in `serp.ts:8-13`).

## UI Styling and Localization

- **Scoped CSS variables and `.dq-*` classes**: `app.css:1-21` scopes custom properties under `[data-bb-plugin="direct-queries"]` and `[data-bb-plugin-root]:not([data-bb-plugin])` using BB `--pk-*` theme tokens with fallbacks; component classes use `.dq-*` inside `@layer components` (`app.css:23-92`).
- **Touch targets**: `components/ui/coarse-pointer-sizing.ts:1-66` provides `max-md:pointer-coarse:*` size classes for shadcn/ui primitives.
- **Bilingual parity**: `en` and `ru` objects in `i18n.ts:3-397` must contain identical keys, verified by `tests/i18n.test.ts:11-13`.
- **Direct report / sheet text in Russian**: Direct sheet column headers (`review.ts:1-23`, `sheets.ts:40-51`, `stats-sheet.ts:12-24`, `weekly-tree.ts:12-28`), verdicts, Jev prompts (`judge.ts:355-391`), and morning lines (`ledger.ts:41-85`) are written in Russian regardless of UI locale.

<!-- lane-pilot:backlinks -->
## Referenced by

- [Direct Queries — Overview](overview.md)
