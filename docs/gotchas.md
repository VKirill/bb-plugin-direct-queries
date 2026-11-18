---
title: Gotchas
type: gotchas
created: 2026-11-18
updated: 2026-11-18
status: active
confidence: high
tags: [gotchas, reliability, pitfalls, edge-cases]
sources:
  - server.ts
  - pipeline.ts
  - model.ts
  - direct.ts
  - ohmyseo.ts
  - bids.ts
  - keyword-growth.ts
  - stats-sheet.ts
  - placements.ts
  - library.ts
  - apply-negatives.ts
  - history.ts
  - runner.ts
  - components/keys.tsx
  - components/pipeline-form.tsx
  - components/history.tsx
  - db.ts
  - judge.ts
  - secrets.ts
  - serp.ts
---

# Gotchas

Known sharp edges, silent defaults, and operational traps found in the codebase.

## Critical

### `library.apply` has no default in `pipelineSchema` and silently gates `negatives.apply`

**Problem:** `library.apply` is a required boolean in `pipelineSchema`, while `negatives.apply` is optional and defaults to `pipe.library.apply` (`model.ts:109-112,168-171`).
**Risk:** Importing hand-written project JSON without `library.apply` fails Zod validation; conversely, setting `library.apply: true` enables Direct writes even if `negatives` is omitted.
**Workaround:** Always set both `library.apply` and `negatives.apply` explicitly in project JSON and inspect the project in the UI before enabling.

`model.ts:109-112,168-171`.

### `bb direct-queries run` executes live Direct writes without `--dry-run`

**Problem:** Only `bb direct-queries pipeline run` (`server.ts:1100-1125`) and `pipeline.preview` RPC (`server.ts:1000-1006`) pass `dryRun = true`; `bb direct-queries run <project> <job>` always passes `dryRun = false` (`server.ts:1087-1099`).
**Risk:** Running `bids`, `keyword-growth`, `library-sync`, or `stats-sheet` manually writes to Direct or Google Sheets immediately whenever the job's `apply` flag is `true`.
**Workaround:** Keep `apply: false` on `bids`, `keywordGrowth`, `placements`, and `library` when testing with `bb direct-queries run`.

`server.ts:1087-1125`, `runner.ts:392-414`.

## High

### `liveDeps.reviewSerp` hardcodes `budget: 25`, `lr: 225`, and `device: "desktop"`

**Problem:** `pipelineSchema` stores `serp.budget`, `serp.lr`, and `serp.device` (`model.ts:103-108`), and the UI exposes `budget` and `lr` inputs (`components/pipeline-form.tsx:369-384`), but `liveDeps.reviewSerp` passes `budget: 25` and omits `lr` and `device` when calling `serp.reviewItem` (`server.ts:370,381`).
**Risk:** Changing SERP budget or region (`lr`) in the project form has no effect on live `night-export` runs; XMLStock always queries `lr = 225`, `device = "desktop"`, up to 25 queries.
**Workaround:** Pass `profile.serp` values through `PipelineDeps.reviewSerp` if per-project region or budget overrides are needed.

`server.ts:355-385`, `serp.ts:229-236`.

### `judgements` table and `"judge"` cache are never invalidated on passport or feedback edits

**Problem:** `pipeline.ts:371-373` skips `judgeQueries` whenever all `(campaignId, queryNorm)` pairs already exist in `judgements`, and `judge.ts:421-425` caches results indefinitely under `"judge2\t<query>\t<campaign>"`.
**Risk:** Updating a project's passport (`passportSet`) or adding client decisions in the sheet does not re-evaluate queries that were already judged in earlier runs.
**Workaround:** Clear rows in `judgements` and `cache` (`ns = 'judge'`) for the project/query if re-judging against an updated passport is required.

`pipeline.ts:369-392`, `judge.ts:421-425`, `db.ts:305-331,445-450`.

### `KeysPanel` in Settings UI omits `ohmyseoAuth`

**Problem:** `SECRET_NAMES` includes `ohmyseoAuth` (`secrets.ts:15`), but `KEY_ROWS` in `components/keys.tsx:15-24` lists only 8 keys (omitting `yandexClientId`, `yandexClientSecret`, which are in `AccountsTab`, and `ohmyseoAuth`, which is in neither tab).
**Risk:** Operators cannot enter `ohmyseoAuth` from the plugin Settings or Accounts UI and will get `Missing setting ohmyseoAuth (Env Catalog OHMY_SEO_MCP_AUTH)` when loading OhMySEO accounts.
**Workaround:** Set `OHMY_SEO_MCP_AUTH` in BB's `env-catalog` plugin or write `ohmyseoAuth` via `PUT /api/v1/plugins/direct-queries/settings`.

`secrets.ts:15,30`, `components/keys.tsx:15-24`.

### `enable`/`disable` CLI and `projects.setEnabled` RPC ignore built-in pipeline jobs

**Problem:** `server.ts:948-950` and `server.ts:1173-1175` look up `p.jobs.find((x) => x.id === jobId)`, which is always `[]` for built-in pipeline projects (`model.ts:336,350-353`).
**Risk:** Calling `bb direct-queries disable <project> bids` returns `jobMissing` instead of disabling the job.
**Workaround:** Toggle `pipeline.bids.enabled`, `pipeline.keywordGrowth.enabled`, `pipeline.stats.enabled`, `pipeline.weeklyTree.enabled`, or `pipeline.library.enabled` via `projects.save` or the Projects UI.

`server.ts:947-951,1172-1176`, `model.ts:224-317,350-353`.

## Medium

### OhMySEO micro-currency conversion depends on exact `FieldNames` matching

**Problem:** `normalizeReportTsv` converts `Cost`/`CostPerConversion*`/`Revenue*` from micros to rubles only when every TSV header cell is in `fields` (`ohmyseo.ts:110-128`). Goal reports return `Conversions_<id>_AUTO`, which is not a valid request `FieldNames` entry, so `direct.ts:1067-1069` boxes `FieldNames` strings via `new String(field)` so `reportFieldNames` returns `undefined` (`ohmyseo.ts:146-151`) and `normalizeReportTsv` falls back to `DIRECT_FIELD_NAME` regex matching.
**Risk:** Refactoring `new String(field)` into plain strings in `direct.ts` would silently leave OhMySEO goal report costs in micros (1,000,000x inflated).
**Workaround:** Keep the boxed `new String(field)` trick or handle suffixed goal columns explicitly in `ohmyseo.ts`.

`direct.ts:1062-1069`, `ohmyseo.ts:110-151`.

### `keyword-growth` requires strictly more than `minImpressions`

**Problem:** `keyword-growth.ts:225` filters with `total.impressions <= minImpressions`.
**Risk:** With default `minImpressions: 10`, a kept query with `10` impressions is skipped; `11+` impressions are required.
**Workaround:** Set `minImpressions` to `N - 1` when an inclusive threshold of `N` is desired.

`keyword-growth.ts:142,225`.

### `pipeline.sheetId` does not extract spreadsheet IDs from URLs

**Problem:** `stats.sheetId` runs `extractSheetId(value)` (`model.ts:144-147`), whereas `pipeline.sheetId` accepts a raw string (`model.ts:101`) and `components/pipeline-form.tsx:241` saves `e.target.value` directly.
**Risk:** Pasting a full `https://docs.google.com/spreadsheets/d/.../edit` URL into the main `Google Sheet ID` field causes Google Sheets API calls to fail with 404.
**Workaround:** Paste only the spreadsheet ID into `pipeline.sheetId`.

`model.ts:83-89,101,144-147`, `components/pipeline-form.tsx:241`.

### `bids` treats `<= 5 ₽` as parked and floors downward moves at `5.01 ₽`

**Problem:** `bids.ts:19,437` skips keywords with `bid <= 5_000_000` (5 ₽) and `bids.ts:547` clamps lowered bids to `PARKED + BID_STEP` (`5.01` ₽).
**Risk:** Keywords with bids of 5 ₽ or lower are never raised or lowered by `bids`.
**Workaround:** Raise bids above `5.01` ₽ manually in Direct for keywords that need automatic bid management (`bids.ts:437,547`).

`bids.ts:19,22,437,547`.

### `syncLibrary` receives all `"minus"` feedback without `campaignId` scoping

**Problem:** In `pipeline.ts:552-554`, `runPipeline` maps `"minus"` rows to `{ phrase: phrase(f.query), campaignId: undefined }`, whereas `runLibrarySync` (`pipeline.ts:701-703`) omits `campaignId` as well.
**Risk:** On `negatives.level === "library"`, a query marked `"В минус"` in one campaign is added to `"ПЗГО - <campaign>"` shared sets for all campaigns in the account.
**Workaround:** Use `negatives.level: "campaign"` or `"adgroup"` when campaign-specific isolation is needed.

`pipeline.ts:552-554,701-703`, `library.ts:251-255`.

## Low

### `passport` CLI subcommand is missing from `bb.cli.register` `commands` metadata

**Problem:** `server.ts:1223-1277` handles `case "passport":` and `server.ts:1333` lists it in usage text, but `commands` (`server.ts:1019-1071`) omits `passport`.
**Risk:** BB CLI help discovery built from `commands` metadata will not show `passport get` / `passport set`, even though the commands execute.
**Workaround:** Invoke `bb direct-queries passport get <project>` / `set <project> --file <path>` directly.

`server.ts:1019-1071,1223-1277,1333`.

### `stats-sheet` idempotency keys solely on date presence in column `A`

**Problem:** `runStatsSheet` skips fetching `keywordReport` for `day` if any row in `'Статистика ключевых фраз'!A2:A` starts with `day` (`stats-sheet.ts:481-487`).
**Risk:** Partial or stale rows for a date are never overwritten automatically.
**Workaround:** Delete that date's rows from `'Статистика ключевых фраз'` before re-running `stats-sheet`.

`stats-sheet.ts:481-498`.

<!-- lane-pilot:backlinks -->
## Referenced by

- [Direct Queries — Overview](overview.md)
