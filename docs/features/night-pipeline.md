---
title: Night Pipeline, Judge, SERP, and Scheduler
type: component
created: 2026-11-18
updated: 2026-11-18
status: active
confidence: medium
tags: [pipeline, judge, serp, scheduler, morning-line, host-jobs]
sources:
  - pipeline.ts
  - judge.ts
  - serp.ts
  - review.ts
  - runner.ts
  - slots.ts
  - ledger.ts
  - jobscript.ts
  - model.ts
  - sheets.ts
  - components/pipeline-form.tsx
  - app.tsx
  - host.ts
  - server.ts
---

# Night Pipeline, Judge, SERP, and Scheduler

Orchestrates the 10-stage built-in `night-export` pipeline (report collection, client feedback, LLM query judging, XMLStock SERP check, negative suggestions, Google Sheet export, negative application, and RSYA placements), alongside legacy host-executed jobs, Moscow-time scheduling, and the daily morning summary.

## Purpose

Automates daily Yandex Direct search-query auditing using the project's structured passport (`pipeline.profile`, `model.ts:102`), delivers a formatted review tab to Google Sheets, and records per-stage run ledgers for the 7-day `Dashboard` grid (`app.tsx:112-178`).

## How it works

1. **Scheduling (`tick`)**: every minute (`server.ts:1009`), `runner.tick()` polls any `alive` host jobs, optionally delivers the morning summary, and invokes `dueSlots(projects, lastTick, now, isSettled)` (`runner.ts:270-387`). `dueSlots` walks minute-by-minute in `Europe/Moscow` (capped at 3 days back, `WALK_CAP`) and emits `"schedule"` slots matching `hours`, `minute`, `weekdays` and `"catch-up"` slots matching `catchUpHours` when `isSettled` is false (no `"running"`, `"green"`, or `"grey"` run for that day) (`slots.ts:11,51-88`, `runner.ts:354-362`).
2. **Night export (`runPipeline`)**: acquires an in-process night lock (`nightRunning`) for the project (`pipeline.ts:230-255`) and runs 10 stages (`PIPELINE_NIGHT_STAGES`, `model.ts:192-203`) in order (`pipeline.ts:308-664`):
   - `token` (required): resolves account and refreshes OAuth tokens if needed (`pipeline.ts:308-315`).
   - `report` (required, `emptyStops`): on `"catch-up"`, reuses `queries` rows in SQLite if present; otherwise resolves `campaignIdsFor`, fetches `SEARCH_QUERY_PERFORMANCE_REPORT` for `day`, saves rows via `replaceQueries`, and stops with `"no-shows"` if 0 rows return (`pipeline.ts:317-338`).
   - `feedback` (optional): pulls `"В минус"`/`"Оставить"` decisions from date tabs in `sheetId` and replaces the `feedback` table (`pipeline.ts:340-360`, `sheets.ts:461-482`).
   - `audit` (required): requires `decisionKey`. If all queries already exist in `judgements`, reuses them (`status: "reused"`, `judge: "cached"`); otherwise `createJudge.judgeQueries` checks exact manual feedback, then SQLite `cache` (`"judge"`), then computes `similarFeedback` (up to 2 `"Оставить"` and 2 `"В минус"` examples with similarity `>= 0.58`) and queries batches of 10 against `gemini-decision-1` (falling back to TypeSafe `jev-1.13.0` on deadline/rejection) (`pipeline.ts:368-413`, `judge.ts:192-214,397-456`).
   - `serp` (optional): runs only when `pipe.serp.enabled` and current Moscow hour `< 6` (`MSK_SERP_END`); otherwise records `"skipped"` (`pipeline.ts:35,415-440`). `createSerp.reviewItem` fetches Yandex top-20 via XMLStock (`xmlstock.com/yandex/xml/`, `groupby=20`, budget 25/night), caches `SerpEntry`, and calls `judgeSnippet` when the site is found (`serp.ts:164-312`).
   - `candidates` (optional): computes group-level `negativeCandidates` and calls `suggestPhrases` for compact negative-phrase suggestions (`pipeline.ts:442-464`). See [Negatives and Library](negatives-and-library.md).
   - `review` (required): `buildReviewRows` aggregates queries case-insensitively, calculates weighted average positions, prioritizes `"Да"` > `"Проверить"` > `"Нет"`, downgrades `"Да"` to `"Проверить"` (or `"Проверить"` to `"Нет"`) when `rivals` exist, and produces the 21 `REVIEW_COLUMNS` (`pipeline.ts:466-495`, `review.ts:1-23,127-234`).
   - `upload` (required): unless `dryRun` or missing `sheetId`, calls `publishDay` to create/update the `YYYY-MM-DD` tab at index `0`, preserving client decisions/comments, clearing `"Предлагаемый минус"` when `"Решение клиента"` is `"Оставить"`, coloring rows (green rivals, pink non-rival `"Да"` candidates), setting a basic filter, and applying strict dropdown validation (`"В минус"`, `"Оставить"`, `"Не уверен"`) (`pipeline.ts:497-515`, `sheets.ts:283-459`).
   - `library` (optional): applies approved negatives via `applyNegatives` or `syncLibrary` unless `dryRun` or `apply` is false (`pipeline.ts:517-567`).
   - `placements` (optional): scores RSYA placements and updates `Площадки` and `ExcludedSites` (`pipeline.ts:569-662`). See [RSYA Placements](rsya-placements.md).
3. **Legacy host jobs**: projects without `pipeline` generate a POSIX `/bin/sh` script via `buildJobScript` (`jobscript.ts:88-119`), dispatch it via `host.start` (`runner.ts:243-267`), and parse `stages.jsonl`, `DQ_METRICS {xmlstock, jev, spendRub, judge}`, `exit`, and `pid` on subsequent ticks (`jobscript.ts:25-86`, `host.ts:88-122`, `runner.ts:290-326`).
4. **Morning summary**: once per Moscow day at `settings.morningLine.hour`, `morningLine` builds a Russian summary (`✅`/`❌`/`⚪`/`⏳`/`❔`) for yesterday's `night-export` (or primary job) across enabled projects and sends it via `host.notify` and/or Telegram (`sendMessage`) (`ledger.ts:38-88`, `runner.ts:330-351`, `server.ts:517-528`).

### Execution Modes and Job Schedules

| Job / Mode | Schedule (MSK) | `reportDay` | Timeout | Source |
|---|---|---|---|---|
| `night-export` (`daily`) | `schedule.hour` (default `3`), catch-up `[4, 6, 9, 12]` | `yesterday` (default) | 300 min | `model.ts:113-118,227-240` |
| `night-export` (`twice`) | `[hour, (hour + 12) % 24]` | `schedule.reportDay` | 300 min | `model.ts:207` |
| `night-export` (`custom`) | Deduplicated sorted `schedule.hours` | `schedule.reportDay` | 300 min | `model.ts:208-213` |
| `library-sync` | `[0, 4, 8, 12, 16, 20]` (when `library.enabled` & `level === "library"`) | `today` | 60 min | `model.ts:241-255` |
| `weekly-tree` | `[0, 4, 8, 12, 16, 18, 20]` (when `weeklyTree.enabled`) | `today` | 60 min | `model.ts:256-270` |
| `stats-sheet` | `[6]` minute `0` (when `stats.enabled`) | `yesterday` | 60 min | `model.ts:271-285` |
| `bids` | `[0, 6, 12, 18]` minute `3` (when `bids.enabled`) | `today` | 60 min | `model.ts:286-300` |
| `keyword-growth` | `[6]` minute `20` (when `keywordGrowth.enabled`) | `today` | 60 min | `model.ts:301-315` |

### Failure behavior

- Required stage failure stops the rest of `night-export` (or sets `DQ_STOP=1` in `jobscript.ts:83`) and turns the day cell `"red"` (`ledger.ts:33`).
- Optional stage failure allows later stages to proceed and turns the day cell `"amber"` (`ledger.ts:34`).
- Judge retries HTTP `429` and `>= 500` with delays `[30, 60, 120, 240, 300]` s (`JEV_WAITS_S`); non-retryable HTTP errors throw `JevRejected`, triggering TypeSafe fallback if `typesafeKey` is set (`judge.ts:92,241-336`).
- XMLStock `fetchXml` retries codes `202` and `210` up to 9 times sleeping 25s (`serp.ts:164-192`); errors inside `reviewItem` return a `"проверить"` row with the error summary instead of crashing the stage (`serp.ts:229-311`).
- Host job exceeding `job.timeoutMin` is marked `"failed"` with `"timeout"` (`runner.ts:315-325`).

## Business rules

- **Project passport (`siteProfileSchema`)**: requires `site`, `company`, `buyer`, `offers`, `advertising_goal`, `boundaries`; `passportCompleteness` scores 8 judged fields (`offers`, `advertising_goal`, `boundaries`, `target_segments`, `non_target`, `geo`, `target_examples`, `non_target_examples`) (`model.ts:29-75`).
- **SERP night window**: live XMLStock requests run only when Moscow hour `< 6`; outside `00–06` MSK, `serp` stage is `"skipped"` and `createSerp.fetchSerp` serves cache hits only (`pipeline.ts:35,416-423`, `serp.ts:159,212`).
- **SERP decision thresholds**: site absent from top-20 -> `"кандидат в минуса"`; `pageFit >= 0.75 && adFit >= 0.75` -> `"оставить"`; `pageFit <= 0.25 && adFit <= 0.25` -> `"кандидат в минуса"`; else `"проверить"` (`serp.ts:249-276`).
- **Query judge thresholds**: see [Data Model — `judgements`](../data-model.md#judgements).
- **Dashboard status colors (`dayStatus`)**: `"running"` > `"grey"` (`no-shows`, disabled job, or off-weekday) > `"red"` (required failure) > `"amber"` (optional failure) > `"green"`, using the latest `runId` by `startedAt` (`ledger.ts:5-36`).

## Public API or commands

- RPCs `overview`, `ledger.list`, `run`, `stage.tail`, `pipeline.run`, `pipeline.preview`, `passportGet`, `passportSet`, `morning.preview` and CLI `status`, `run`, `pipeline run`, `passport`, `morning` are documented in [API Reference](../api.md).

| Export | Location | Purpose |
|---|---|---|
| `createRunner` | `runner.ts:117-489` | Scheduler tick, run orchestration, overview & ledger queries |
| `dueSlots`, `moscowParts`, `addDays` | `slots.ts:34-88` | Moscow calendar slot calculation |
| `dayStatus`, `morningLine` | `ledger.ts:22-88` | Run status aggregation and Russian summary formatter |
| `buildJobScript` | `jobscript.ts:88-119` | POSIX shell script generator for host projects |
| `runPipeline`, `campaignIdsFor`, `isNightExportRunning` | `pipeline.ts:206-255` | Built-in pipeline runner and night lock |
| `createJudge`, `feedbackSimilarity`, `similarFeedback` | `judge.ts:171-214,219-522` | Gemini / TypeSafe Jev client and client-feedback similarity |
| `createSerp`, `cleanSerpText` | `serp.ts:99-105,145-315` | XMLStock SERP fetcher and snippet review |
| `buildReviewRows`, `REVIEW_COLUMNS` | `review.ts:1-23,127-234` | 21-column client review table builder |

## Gotchas

- `pipelineJobs` hardcodes `minute: 0` for `night-export`, `library-sync`, `weekly-tree`, and `stats-sheet`, `minute: 3` for `bids`, and `minute: 20` for `keyword-growth` (`model.ts:224-317`).
- When `schedule.mode` is `"custom"` with an empty `hours` array, `scheduleHours` falls back to `[schedule.hour ?? 3]` (`model.ts:208-214`).
- `runPipeline` in `liveDeps` passes `budget: 25` to `createSerp` (`server.ts:370`), ignoring `pipe.serp.budget`, while `pipe.serp.lr` and `pipe.serp.device` are not forwarded by `reviewSerp` (`server.ts:355-385`) so `createSerp` defaults to `lr = 225` and `device = "desktop"` (`serp.ts:235-236`).
- `judgements` reuse checks only whether every `(campaignId, queryNorm)` in the day's queries is already stored (`pipeline.ts:371-373`); updating a passport or client feedback does not invalidate previously stored `judgements` or `"judge"` cache rows.

<!-- lane-pilot:backlinks -->
## Referenced by

- [Architecture](../architecture.md)
- [Direct Queries — Overview](../overview.md)
