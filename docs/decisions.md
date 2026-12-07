---
title: Architectural Decisions
type: decisions
created: 2026-11-18
updated: 2026-11-18
status: active
confidence: medium
tags: [decisions, adr, architecture]
sources:
  - judge.ts
  - direct.ts
  - ohmyseo.ts
  - history.ts
  - bids.ts
  - model.ts
  - pipeline.ts
  - runner.ts
  - server.ts
  - apply-negatives.ts
  - host.ts
  - jobscript.ts
  - keyword-growth.ts
  - weekly-tree.ts
---

# Architectural Decisions

Recorded architectural decisions derived from the implementation and git history.

## 008. Stable offline report names and bounded wait (`active`)

**Context:** Direct offline reports (`SEARCH_QUERY_PERFORMANCE_REPORT`, `CUSTOM_REPORT`, `CRITERIA_PERFORMANCE_REPORT`) can remain queued (`201`/`202`) past a single run timeout, and OhMySEO MCP calls time out if left unbounded.
**Decision:** Generate deterministic `ReportName` values via `stableReportName` (`direct.ts:274-304`), cap Direct report polling via `MAX_REPORT_TRIES` (`direct.ts:7`) and `REPORT_WAIT_BUDGET_MS` (`direct.ts:9,378-406`), throwing `reportNotReady` (`direct.ts:306-313`), and cap OhMySEO tool calls with `OHMY_CALL_TIMEOUT_MS` (`ohmyseo.ts:5,162,208-210`).
**Status:** active
**Consequences:** Catch-up runs and retries reuse the already-queued Direct report instead of creating duplicates; reports taking over 4 minutes fail fast with `"report not ready"` for the next catch-up slot.
**Sources:** `direct.ts`, `ohmyseo.ts`, commit `c8fd0a7`.

## 007. Never touch campaign budgets in bid automation (`active`)

**Context:** Automated bid tuning needs to optimize search keyword positions without risking unintended daily or weekly budget changes in Yandex Direct.
**Decision:** `bids.ts` only reads `keywordbids`/`keywords` and writes `keywordbids.set` (`SearchBid`) along the auction traffic ladder (`[85, 90, 95, 100, 110, 120]`%), leaving campaign budgets untouched and capping per-run reductions at 30% (`5.01` ₽ floor).
**Status:** active
**Consequences:** Budget allocation remains strictly under operator control; `bids` requires `apply: true` (default `false`) before mutating keyword bids.
**Sources:** `bids.ts:15-24,163,544-589`, `direct.ts:702-763`, commit `16719e8`.

## 006. Write-through history proxy plus hourly Direct feed with 10-minute echo suppression (`active`)

**Context:** Mutations come from both plugin runs/RPC/CLI and manual edits in the Yandex Direct web UI; polling Direct's `changes` feed also sees changes the plugin itself just wrote.
**Decision:** Wrap Direct writes in `withHistory` (`history.ts:187-535`) to capture `before → after` with `source`/`actor`, run hourly `syncDirectChanges` (`server.ts:1010-1014`) against Direct's `changes.checkCampaigns`/`changes.check`, and suppress `direct` rows that match a non-`direct` `after` value recorded within the last 10 minutes (`ECHO_MS`).
**Status:** active
**Consequences:** Manual edits in Direct are attributed to `"direct"` without duplicating plugin writes, while later manual reverts to an older value after 10 minutes are still captured.
**Sources:** `history.ts:187-807`, `server.ts:843-909,1010-1014`, commit `6d65540`.

## 005. Google `gemini-decision-1` primary judge with TypeSafe `jev-1.13.0` fallback (`active`)

**Context:** Query, negative-phrase, snippet, and bid judging previously depended on OpenLux; reliability and latency required a direct Google Decision API integration with a fallback backend.
**Decision:** Send judge requests first to Google `gemini-decision-1` (`DECISION_URL` with `x-goog-api-key`) and fall back to TypeSafe Jev (`TYPESAFE_URL`, `jev-1.13.0`) on `JevRejected` or after `decisionDeadline`.
**Status:** active
**Consequences:** OpenLux is removed; runs succeed on Google Decision API alone while preserving TypeSafe as an optional backup when `typesafeKey` is configured.
**Sources:** `judge.ts:88-93,292-337`, commit `14a22e2`.

## 004. Four-level negative keyword targeting (`active`)

**Context:** Not all Yandex Direct accounts use `"ПЗГО - <campaign>"` shared negative keyword sets; operators need to write negatives directly onto campaigns, ad groups, or keywords.
**Decision:** Introduce `negatives.level` (`"library" | "campaign" | "adgroup" | "keyword"`) in `pipelineSchema`, keeping `"library"` on `library.ts` (and the standalone `library-sync` job) while routing `"campaign"`, `"adgroup"`, and `"keyword"` through `applyNegatives` (`apply-negatives.ts`).
**Status:** active
**Consequences:** Single-word keyword minus-words can be attached to matching keywords, multi-word phrases fall back to ad groups, and Direct campaign rejections skip only the rejected campaign instead of aborting the batch.
**Sources:** `model.ts:77,121-125,168-171,241`, `apply-negatives.ts:15-24,330-402`, `pipeline.ts:517-566`, commit `1d7bc74`.

## 003. Dual Direct transport: Yandex OAuth and OhMySEO MCP gateway (`active`)

**Context:** Agencies manage some Direct accounts via direct Yandex OAuth tokens and others via an OhMySEO MCP server without local OAuth credentials.
**Decision:** Abstract `createDirectClient` over a `DirectTransport` interface (`direct.ts:189-192`), implementing direct JSON v5 HTTP in `direct.ts` and MCP `yandex_direct_api` calls (with `confirm: true` on writes and micro-to-ruble report normalization) in `ohmyseo.ts`.
**Status:** active
**Consequences:** All pipeline stages, analytics, bids, and history sync work identically across both account sources; OhMySEO report TSV quirks require header-aware micro conversion in `normalizeReportTsv`.
**Sources:** `direct.ts:189-192,432-445`, `ohmyseo.ts:99-144,237-275`, `server.ts:264-279`, commits `761f2f7`, `6d2ca85`.

## 002. Built-in TypeScript pipeline alongside legacy host shell jobs (`active`)

**Context:** Early projects ran external Python/shell scripts on a BB Host Agent (`jobscript.ts`, `host.ts`), which required per-host script maintenance and SSH/agent setup.
**Decision:** Support `project.pipeline` (`model.ts:91-173`) executed directly in-process by `server.ts` (`pipeline.ts`, `bids.ts`, `keyword-growth.ts`, `stats-sheet.ts`, `weekly-tree.ts`), while preserving `project.jobs` + `hostContract` for legacy host-dispatched projects (`runner.ts:212-267`).
**Status:** active
**Consequences:** Built-in pipeline projects need no Host Agent or local Python scripts and share SQLite caches and `withHistory` tracking, while legacy shell projects continue running without migration.
**Sources:** `model.ts:224-353`, `runner.ts:212-267`, `host.ts:65-149`, `jobscript.ts:88-119`.

## 001. Serialized server mutation queue and in-process night lock (`active`)

**Context:** Background 1-minute `tick` cron, hourly `history-sync`, RPC calls, and CLI commands concurrently read/write KV `"projects"`, `"runs"`, and SQLite tables, and intraday jobs (`library-sync`, `weekly-tree`, `keyword-growth`) would race with `night-export`.
**Decision:** Route KV/DB state mutations and reads through a promise chain `serial(...)` (`server.ts:622-630`), disallow concurrent runs on the same `project.pipeline` project (`runner.ts:196-197`), and guard intraday jobs with `isNightExportRunning(project.id)` (`pipeline.ts:230-234`).
**Status:** active
**Consequences:** Eliminates lost updates in KV arrays and prevents overlapping Direct mutations during night runs, at the cost of queueing concurrent RPC/CLI calls behind an active in-process pipeline execution.
**Sources:** `server.ts:622-630,912-1014`, `runner.ts:195-197`, `pipeline.ts:230-234,686-692`, `weekly-tree.ts:259-261`, `keyword-growth.ts:139-141`, commit `556ee09`.

## 012. Client-centric cabinet with Structured Modules and read-only Metrika (`active`)

**Context:** Marketers manage 2–10+ clients across multiple sites, separate Direct/Metrika accounts, manual/agent work, and optimization hypotheses, which did not fit a pipeline-only project list.
**Decision:** Introduce `Client` as the top-level entity in `src/modules/clients/` with automatic KV-to-SQLite migration, a 3-stream changelog (`worklog`), hypothesis before/after snapshots (`hypotheses`), and read-only Yandex Metrika (`metrika`), while keeping `Project` as the automation/schedule unit.
**Status:** active
**Consequences:** Existing `bb direct-queries` CLI commands and KV schedules remain backward-compatible; new subsystems follow Structured Modules (`src/modules/<module>/`) without rewriting legacy root pipeline files.
**Sources:** `src/modules/clients/`, `src/modules/worklog/`, `src/modules/hypotheses/`, `src/modules/metrika/`, `app.tsx`.

<!-- lane-pilot:backlinks -->
## Referenced by

- [Direct Queries — Overview](overview.md)
