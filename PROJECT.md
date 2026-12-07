---
title: bb-plugin-direct-queries — Project Reference
updated: 2026-11-18
sources:
  - package.json
  - server.ts
  - model.ts
  - runner.ts
  - pipeline.ts
  - db.ts
  - host.ts
  - app.tsx
  - docs/architecture.md
  - docs/api.md
  - docs/data-model.md
  - docs/conventions.md
  - docs/testing.md
  - docs/gotchas.md
---

# bb-plugin-direct-queries — Project Reference

## Identity

- **Package**: `bb-plugin-direct-queries` v0.5.0 (`package.json`), BB plugin id `direct-queries`, display title «Панель Яндекс Директ».
- **Engines**: BB `>=0.46`, `@get-bb/plugin-sdk >=0.6.49`, TypeScript ESM (`package.json:4-8`).
- **Overview**: [docs/overview.md](docs/overview.md), [docs/architecture.md](docs/architecture.md).

## Entry points

- **Server**: `server.ts` (`plugin` default export, `rpcContract` including `clients.*`, `worklog.*`, `hypotheses.*`, `metrika.*`, 2 HTTP OAuth routes, 2 cron jobs `tick` & `history-sync`, CLI commands under `bb direct-queries` including `client brief|work|hypothesis`). See [docs/api.md](docs/api.md).
- **UI**: `app.tsx` (`definePluginApp` registering `navPanel` slot `"direct-queries"`, full-width 4-tab layout: Clients, Automation Pulse, Connections, Settings + 5-tab Client Card) + `src/modules/*/ui/` + `components/*.tsx`.
- **Modules**: Structured Modules under `src/modules/{clients,worklog,hypotheses,metrika,automation,settings}/` alongside legacy root domain modules.
- **Host Agent**: `host.ts` (`experimental_defineHostEntry`, `hostContract`: `start`, `status`, `tail`, `notify` for legacy `project.jobs`).
- **Storage**: SQLite via `bb.storage.database()` + `MIGRATIONS` (`db.ts`), JSON state via `bb.storage.kv` (`runner.ts`). See [docs/data-model.md](docs/data-model.md).

## Critical invariants

- **Serialized mutation queue**: All KV/SQLite-touching RPCs, CLI writes, and `tick`/`history-sync` schedules pass through `serial(...)` (`server.ts:622-630`). See [docs/architecture.md](docs/architecture.md#invariants).
- **Night lock & single active run**: `startOne` forbids concurrent runs on a `project.pipeline` project (`runner.ts:196-197`), and `library-sync`, `weekly-tree`, `keyword-growth` skip while `isNightExportRunning(projectId)` is true (`pipeline.ts:230-234`).
- **Write gating**: Direct mutations require both `!dryRun` and the job's `apply` flag (`false` by default except `library.apply` which is required in `pipelineSchema`). See [docs/features/negatives-and-library.md](docs/features/negatives-and-library.md) and [docs/features/bids-and-growth.md](docs/features/bids-and-growth.md).
- **No budget mutations**: `DirectClient` never modifies campaign budgets (`bids.ts` only updates keyword `SearchBid`). See [docs/decisions.md](docs/decisions.md#007-never-touch-campaign-budgets-in-bid-automation-active).
- **Empty campaign filter stops early**: `campaignSelectionEmpty` aborts report fetching instead of widening to all campaigns (`pipeline.ts:226-228`).
- **Moscow time**: All scheduled slots, morning summaries, and SERP night windows (`00–06` MSK) use `Europe/Moscow` (`slots.ts:13-43`).

## Conventions

- **Flat root ESM TypeScript**: Backend modules live at repo root and use explicit `.ts` import extensions (`tsconfig.json:16-17`); React components use `@/*` alias (`tsconfig.json:20-24`). See [docs/conventions.md](docs/conventions.md).
- **Dependency injection**: Jobs and external clients accept `*Deps` / port objects (`fetch`, `sleep`, `now`, `cache`, `db`) for deterministic testing.
- **Secret masking**: Errors written to `LedgerRow.firstError` or UI banners pass through `maskText(...)`.
- **i18n parity**: `en` and `ru` dictionaries in `i18n.ts` must keep identical keys (`tests/i18n.test.ts:11-13`).

## Common gotchas

- `bb direct-queries run` has no `--dry-run` flag; only `pipeline run` and `pipeline.preview` dry-run ([docs/gotchas.md](docs/gotchas.md)).
- `liveDeps.reviewSerp` hardcodes `budget: 25`, `lr: 225`, `device: "desktop"`, ignoring project form values ([docs/gotchas.md](docs/gotchas.md)).
- `judgements` table and `"judge"` cache are not invalidated when the project passport or feedback changes ([docs/gotchas.md](docs/gotchas.md)).
- `direct.ts` boxes goal report `FieldNames` via `new String(field)` so `ohmyseo.ts` converts micros to rubles ([docs/gotchas.md](docs/gotchas.md)).

## Useful commands

```bash
npm run typecheck                                # tsc --noEmit
npm test                                         # vitest run (excludes tests/live/**)
npm run build                                    # bb plugin build
npx vitest run --config vitest.live.config.ts    # read-only live tests (needs env vars)
```

See [docs/testing.md](docs/testing.md) and [docs/deployment.md](docs/deployment.md).

## Where to look next

- [docs/api.md](docs/api.md) — RPC, HTTP, Host, and CLI contracts.
- [docs/data-model.md](docs/data-model.md) — SQLite tables, KV keys, and cache namespaces.
- [docs/features/night-pipeline.md](docs/features/night-pipeline.md) — `night-export`, Jev judge, XMLStock SERP, and scheduler.
- [docs/features/accounts-and-auth.md](docs/features/accounts-and-auth.md) — OAuth, OhMySEO transport, and secrets.
- [docs/features/negatives-and-library.md](docs/features/negatives-and-library.md) — negative phrases, shared libraries, and 4-level apply.
- [docs/features/rsya-placements.md](docs/features/rsya-placements.md) — RSYA scoring and `ExcludedSites`.
- [docs/features/bids-and-growth.md](docs/features/bids-and-growth.md) — traffic-ladder bids and keyword growth.
- [docs/features/analytics-and-sheets.md](docs/features/analytics-and-sheets.md) — analytics, `stats-sheet`, and `weekly-tree`.
- [docs/features/change-history.md](docs/features/change-history.md) — `withHistory` and `syncDirectChanges`.
