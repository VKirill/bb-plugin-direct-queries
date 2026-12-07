---
title: Analytics, Statistics Sheet, and Weekly Spend Tree
type: component
created: 2026-11-18
updated: 2026-12-07
status: active
confidence: medium
tags: [analytics, stats-sheet, weekly-tree, google-sheets, reporting]
sources:
  - analytics.ts
  - stats-sheet.ts
  - weekly-tree.ts
  - sheets.ts
  - direct.ts
  - components/analytics.tsx
  - server.ts
  - model.ts
  - db.ts
---

# Analytics, Statistics Sheet, and Weekly Spend Tree

Computes per-account spend/click/conversion/CPA analytics and optimization recommendations, maintains three keyword-statistics Google Sheet tabs daily at 06:00 MSK, and publishes a collapsible multi-week spend tree tab.

## Purpose

Gives operators and agents quick account diagnostics (`analytics.ts`) alongside automated Google Sheets reporting tabs for daily keyword dynamics (`stats-sheet.ts`) and hierarchical week → campaign → query spend analysis (`weekly-tree.ts`). When a client has a Yandex Metrika counter bound (`src/modules/metrika/`), `AnalyticsTab` also resolves human-readable goal names instead of numeric IDs and displays basic Metrika metrics (visits, conversions, bounce rate).

## How it works

### Account Analytics (`analytics.ts` + `AnalyticsTab`)

1. `analyticsFor` (`server.ts:704-728`) rejects `from > to` with `"badPeriod"`, checks the 30-minute SQLite `"analytics"` cache (`db.ts:418-428`), and otherwise calls `runAnalytics`.
2. When `goals` is omitted, `runAnalytics` fetches campaigns across all 6 `ALL_CAMPAIGN_STATES` (`ON`, `SUSPENDED`, `OFF`, `ENDED`, `ARCHIVED`, `CONVERTED`) and reads `PriorityGoals` via `campaignGoals` (`analytics.ts:190-203`, `direct.ts:1019-1044`).
3. `performanceReport` splits goals into chunks of `10` (`GOALS_PER_REPORT`), runs `CUSTOM_REPORT` per chunk, and merges `Conversions_<id>_AUTO` / `CostPerConversion_<id>_AUTO` columns by `Date|CampaignId|AdNetworkType` (`direct.ts:68-87,1046-1125`).
4. `summarize` aggregates totals, `byDay`, `byCampaign` (with `searchCtr` computed strictly on `AdNetworkType === "SEARCH"` rows), and `byGoal` (`analytics.ts:69-157`), and `recommend` flags campaign anomalies (`analytics.ts:159-188`).

### Statistics Sheet (`stats-sheet` job)

1. Runs at `06:00` MSK for `reportDay: "yesterday"` when `pipe.stats?.enabled` and `pipe.stats.sheetId` are set (`model.ts:271-285`, `stats-sheet.ts:461-464`).
2. Checks whether `day` already appears in column `A` of `"Статистика ключевых фраз"` (`STATS_TAB`); if not, fetches `keywordReport` and appends sorted rows (`Clicks` desc, `Impressions` desc) via `appendRows` (`stats-sheet.ts:89-147,480-498`).
3. Rebuilds `"Динамика"` (`STATS_DYNAMICS_TAB` — keyword × date matrix of impression-weighted average positions, with cell notes combining impressions, clicks, CTR, spend, CPC, traffic %, and bid changes from `"Ставки"`) and `"Статистика по дням"` (`STATS_CORRECTIONS_TAB` — 6 metric rows per keyword/campaign) (`stats-sheet.ts:170-428,499`).

### Weekly Spend Tree (`weekly-tree` job)

1. Runs at `[0, 4, 8, 12, 16, 18, 20]` MSK when `pipe.weeklyTree?.enabled` is true, skipping if `isNightExportRunning(project.id)` is true (`model.ts:256-270`, `weekly-tree.ts:259-261`).
2. Computes dates from the Monday `weeks - 1` weeks before `mondayOf(day)` (default `weeks = 8`, range `1..52`) through `day` (`model.ts:138`, `weekly-tree.ts:275-278`).
3. For each date, reads settled days (`> 3` days old, `SETTLE_DAYS = 3`) from `"weekly-tree"` SQLite cache if present, otherwise calls `searchQueryReport` and caches settled days (`weekly-tree.ts:30,286-307`).
4. `build` aggregates weeks (newest first), campaigns (by descending cost), paid queries (by descending cost), and a single summary row (`"без расхода: N запросов"`) for zero-cost queries, generating collapsible Google Sheets row groups (`depth` 1 and 2) published by `publishWeeklyTree` to `"Расходы по неделям"` (`weekly-tree.ts:140-211,308-315`, `sheets.ts:654-774`).

### Analytics Recommendations and Sheet Tabs

| Feature / Output | Trigger / Condition | Details | Source |
|---|---|---|---|
| `zeroConversions` rec | `conversions === 0 && cost > 0` | Flags campaigns spending without conversions | `analytics.ts:164-166` |
| `highCpa` rec | `campaign.cpa > 1.5 * accountCpa` | Flags campaigns 50%+ above account CPA | `analytics.ts:167-169` |
| `lowSearchCtr` rec | `searchImpressions >= 1000 && searchCtr < 1` | Flags low search CTR (`< 1%`) | `analytics.ts:170-172` |
| `costShare` rec | `byCampaign.length >= 2 && costShare > 0.5 && convShare < 0.2` | Flags `> 50%` spend with `< 20%` conversions | `analytics.ts:173-185` |
| `"Статистика ключевых фраз"` | `stats.enabled && stats.sheetId` | Appended once per `day` with 11 `STATS_HEADER` columns | `stats-sheet.ts:7,12-24,480-498` |
| `"Динамика"` & `"Статистика по дням"` | `stats.enabled && stats.sheetId` | Cleared and rewritten on every `stats-sheet` run; reads `"Ставки"` tab | `stats-sheet.ts:8-10,242-426` |
| `"Расходы по неделям"` | `weeklyTree.enabled && sheetId` | Rebuilt at index `0` with frozen row/col 1 and `addDimensionGroup` | `sheets.ts:39,654-774` |

### Failure behavior

- `appendRows` sends `appendValues` with `retry: false` (`sheets.ts:797-802`) and on error checks column `A` via `readValues` to treat the append as succeeded if every row's column-A key is already present, avoiding duplicate appends when a response is lost (`stats-sheet.ts:97-110`).
- `performanceReport` throws `DirectApiError(0, "report header mismatch")` if a row has `Date === "Date"` (`direct.ts:1046-1088`).
- `AnalyticsTab` cancels or ignores stale async responses via `cancelled` flags and `requestRef` sequence checks when switching accounts or filters (`components/analytics.tsx:78-91,123-147`).

## Business rules

- **Goal conversion summing**: when explicit or discovered `goals` are passed, `summarize` sums `Conversions_<goal>_AUTO` across all goal IDs (matching Direct's multi-goal attribution counting) (`analytics.ts:63-67`).
- **Settled day caching**: `weekly-tree` caches daily query rows permanently in `"weekly-tree"` only when `(day - date) > 3` days (`weekly-tree.ts:30,287-305`).
- **Rounding**: `weekly-tree` uses Python-compatible round-half-to-even (`round`) for costs, CPC, spend share, and positions (`weekly-tree.ts:69-78`).
- **Night lock**: `weekly-tree` skips while `isNightExportRunning(project.id)` is true (`weekly-tree.ts:259-261`).

## Public API or commands

- `analytics` RPC and `bb direct-queries stats` CLI are documented in [API Reference](../api.md).

| Export | Location | Purpose |
|---|---|---|
| `runAnalytics`, `summarize`, `recommend`, `recommendationText` | `analytics.ts:69-233` | Performance reporting and anomaly recommendations |
| `runStatsSheet`, `appendRows`, `STATS_HEADER` | `stats-sheet.ts:12-24,89-121,430-509` | Idempotent sheet append and dynamics/corrections builder |
| `runWeeklyTree`, `build`, `WEEKLY_TREE_HEADER`, `SETTLE_DAYS` | `weekly-tree.ts:12-30,140-327` | Weekly spend tree builder and job runner |

## Gotchas

- `extractSheetId` automatically parses Google Sheets URLs (`/spreadsheets/d/<id>`) for `stats.sheetId` (`model.ts:83-89,144-147`), whereas `pipeline.sheetId` stores the raw string without calling `extractSheetId` (`model.ts:101`).
- `stats-sheet` checks only whether `day` exists in column `A` (`stats-sheet.ts:481-485`); if a day was partially written or needs re-fetching, its rows must be deleted from `"Статистика ключевых фраз"` first.
- `weekly-tree` passes `!opts.dryRun` to skip publishing (`weekly-tree.ts:309`), and `stats-sheet` returns immediately on `opts.dryRun === true` (`stats-sheet.ts:465-467`), even though `bb direct-queries run` has no `--dry-run` flag (`server.ts:1087-1099`).

<!-- lane-pilot:backlinks -->
## Referenced by

- [Architecture](../architecture.md)
- [Direct Queries — Overview](../overview.md)
