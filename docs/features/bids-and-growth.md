---
title: Search Bids and Keyword Growth
type: component
created: 2026-11-18
updated: 2026-11-18
status: active
confidence: medium
tags: [bids, keyword-growth, traffic-ladder, judge, yandex-direct]
sources:
  - bids.ts
  - keyword-growth.ts
  - db.ts
  - direct.ts
  - stats-sheet.ts
  - history.ts
  - model.ts
  - server.ts
---

# Search Bids and Keyword Growth

Adjusts search keyword bids every 6 hours along Yandex Direct's traffic-volume ladder using the Jev judge, and promotes approved kept search queries into new ad-group keywords daily at 06:20 MSK.

## Purpose

Automates search bid optimization without touching campaign budgets (`bids.ts:341-668`) and expands ad groups with high-impression queries already marked `"Оставить"` by the client (`keyword-growth.ts:93-373`).

## How it works

### Search Bids (`bids` job)

1. Runs at `[0, 6, 12, 18]` minute `3` MSK when `pipe.bids?.enabled` is true (`model.ts:286-300`).
2. Fetches `"ON"` campaigns matching `pipe.campaignFilter`, excluding any campaign whose name contains a substring in `bids.skipCampaigns` (default `["По минималке"]`) (`bids.ts:394-411`).
3. Reads `keywordBids` (`ServingStatuses: ["ELIGIBLE"]`) and `keywords`, skipping keywords with empty auction forecast, parked bids (`<= 5_000_000` micros = 5 ₽), or `"---autotargeting"` (`bids.ts:19,413-450`).
4. Fetches today's `CRITERIA_PERFORMANCE_REPORT` (`CriterionId`, `Impressions`, `AvgImpressionPosition`) and updates `bid_state` (`loadBidState`/`saveBidState`) to accumulate `sinceImpressions` and `sinceWeighted` across runs (`bids.ts:452-492`).
5. Evaluates each candidate (`bids.ts:496-537`):
   - If `bid < need` (cheapest bid for `>= 95%` traffic volume), schedules an automatic raise to `need` without asking the judge (`bids.ts:306-314,509-516`).
   - Otherwise, if `sinceImpressions >= 10` (`MIN_IMPRESSIONS`) and weighted average position is `> 3` (`"up"`) or `< 1.5` (`"down"`), extracts up to 3 candidate points from `ladder` (`[85, 90, 95, 100, 110, 120]`% + forecast top) and asks Jev in batches of 10 (`choose`), falling back to `options[0]` if Jev fails (`bids.ts:15-21,110-161,224-272,517-576`).
   - Downward moves are clamped to `Math.max(point.bid, cutFloor(bid), 5_010_000)` (`30%` max cut per run rounded up to `10_000`-micro steps, floor `5.01` ₽) (`bids.ts:19,22-23,163,547`).
6. When `bids.apply && !opts.dryRun`, calls `setKeywordBids` in batches of 1000, resets `sinceImpressions`/`sinceWeighted` to `0` for `res.ok` keywords, records `SearchBid` changes via `recordChange`, saves `bid_state`, and appends applied changes to the `"Ставки"` tab of `pipe.stats.sheetId` if `pipe.stats?.enabled` (`bids.ts:582-652`).

### Keyword Growth (`keyword-growth` job)

1. Runs at `06:20` MSK when `pipe.keywordGrowth?.enabled` is true, skipping if `isNightExportRunning(project.id)` is true (`model.ts:301-315`, `keyword-growth.ts:135-141`).
2. Resolves `"ON"` campaigns matching `campaignFilter` and fetches `searchQueryReport` for the last `days` (default `5`) (`keyword-growth.ts:143-170`).
3. Loads `feedback` rows and keeps only queries matching a `"keep"` decision and not matching any `"minus"` decision (matching either blank campaign or `" | "`-split campaign names) (`keyword-growth.ts:172-194`).
4. Filters for `directSafe(query)` non-empty, `<= 7` words (`MAX_WORDS`), every word `<= 35` chars (`MAX_WORD_LENGTH`), and `impressions > minImpressions` (strictly greater than `minImpressions`, default `10`) (`keyword-growth.ts:12-13,142,221-231`).
5. Picks the `AdGroupId` with the most impressions for that query and the `CriterionId` source keyword with the most impressions inside that group, deduplicates against existing group keywords via `keywordWords` (stripping `-word` tokens and Direct operators `[ ] ! + "`, then `phraseKey`), and copies the source keyword's `Search.Bid` (`keyword-growth.ts:66-74,232-295`).
6. When `growth.apply && !opts.dryRun`, calls `addKeywords`, logs added keyword IDs via `recordChange` (`source: "job"`, `actor: "keyword-growth"`, `field: "Keyword"`), and appends rows to the `"Новые фразы"` tab of `pipe.stats.sheetId` (`keyword-growth.ts:297-360`).

### Modes and Defaults

| Job | Config flags | `apply` default | Key thresholds | Source |
|---|---|---|---|---|
| `bids` | `bids.enabled`, `bids.apply`, `bids.skipCampaigns` | `false` | Parked `<= 5` ₽; floor `5.01` ₽; `MIN_IMPRESSIONS = 10`; target traffic `95%`; pos `1.5..3`; max cut `30%`; step `0.01` ₽ | `bids.ts:15-25`, `model.ts:150-156` |
| `keyword-growth` | `keywordGrowth.enabled`, `keywordGrowth.apply`, `minImpressions`, `days` | `false` | `days = 5`; `impressions > minImpressions` (`10`); `<= 7` words; word `<= 35` chars | `keyword-growth.ts:12-13,142-143,224-228`, `model.ts:157-164` |

### Failure behavior

- In `bids`, if `keywordBids([id])` fails for some campaigns, those campaigns are noted in `firstError`; if all campaigns fail, the run finishes `"failed"` (`bids.ts:415-424`).
- Rejected `setKeywordBids` items (`bids.ts:587-592`) keep their `bid_state` accumulators and receive no `recordChange` (`bids.ts:594-615`) or `saveBidState` reset (`bids.ts:617-621`).
- In `runBids` and `runKeywordGrowth`, a sheet append error is appended to `notes` for `firstError` (`sheet: ...`) without failing the Direct write status (`bids.ts:649-660`, `keyword-growth.ts:356-367`).
- In `bids`, `choose` falls back to `options[0]` (`"fallback"`) when Jev is unavailable or returns invalid `cN` choices (`bids.ts:224-270`).

## Business rules

- **Campaign budgets untouched**: `bids` only reads/sets keyword `SearchBid` (`direct.ts:702-763`, `bids.ts:587-589`).
- **Bid judge deadline**: `server.ts:581` sets `decisionDeadline: Date.now() + 20 * 60_000` (20 minutes) for the `bids` judge.
- **No `--dry-run` CLI flag on `run`**: previewing `bids` or `keyword-growth` runs via `bb direct-queries run <project> <job>` while `apply` is `false` (`server.ts:1087-1099`, `bids.ts:582,627`, `keyword-growth.ts:297,302`).

## Public API or commands

- Triggered on schedule or via `run` RPC / `bb direct-queries run <project> bids|keyword-growth`. See [API Reference](../api.md).

| Export | Location | Purpose |
|---|---|---|
| `runBids`, `ladder`, `options`, `cutFloor`, `choose` | `bids.ts:110-283,341-668` | Traffic-ladder bid adjustment job and helpers |
| `runKeywordGrowth`, `keywordWords` | `keyword-growth.ts:66-74,93-373` | Kept-query keyword promotion job and normalizer |

## Gotchas

- `runKeywordGrowth` requires `total.impressions > minImpressions` (`keyword-growth.ts:225`) — strictly greater than, so `minImpressions: 10` requires at least `11` impressions.
- `runBids` fetches `keywordBids` (`bids.ts:417`) and skips items with `bid <= PARKED` (`5_000_000`, 5 ₽) (`bids.ts:19,437`), while downward moves floor at `PARKED + BID_STEP` (`5.01` ₽) (`bids.ts:22,547`) so lowered bids do not become parked.
- When `bids` runs with `apply: false`, `saveBidState` is not called (`bids.ts:584-624`), so preview runs do not advance `bid_state` memory.

<!-- lane-pilot:backlinks -->
## Referenced by

- [Architecture](../architecture.md)
- [Direct Queries — Overview](../overview.md)
