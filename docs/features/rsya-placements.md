---
title: RSYA Placements Filtering
type: component
created: 2026-11-18
updated: 2026-11-18
status: active
confidence: medium
tags: [placements, rsya, google-sheets, yandex-direct]
sources:
  - placements.ts
  - sheets.ts
  - pipeline.ts
  - model.ts
  - direct.ts
  - history.ts
  - server.ts
---

# RSYA Placements Filtering

Scores Yandex Direct ad-network (`AD_NETWORK`) placements against a built-in template and passport rules, publishes the `Площадки` Google Sheet tab, and merges exclusions into each campaign's `ExcludedSites`.

## Purpose

Identifies wasteful or mobile-app RSYA placements over a configurable lookback window (`placements.days`, 1–31 days, default 7) (`model.ts:127-134`) and keeps manual client overrides in sync with Direct campaign exclusions.

## How it works

1. During the `placements` stage of `night-export`, if `pipe.placements?.enabled` is true, `pipeline.ts:579-587` fetches `placementsReport` (`CUSTOM_REPORT` filtered to `AdNetworkType = AD_NETWORK`) over `[day - days + 1, day]`.
2. `resolveTemplate` loads the selected base template (`"safe"`, `"apps-and-games"`, or `"strict"`), appends a `keep` regex for the passport's own `profile.site` domain (stripping `www.`), and parses `profile.placement_rules` lines starting with `exclude:` or `keep:` (`placements.ts:59-88`).
3. `evaluatePlacements` compiles regex rules case-insensitively (`"i"`) and evaluates each row: `keep` rules run first (producing `"keep"`), then deny rules run (producing `"exclude"`), and unmatched rows become `"watch"` (`placements.ts:141-201`).
4. If `sheetId` is set and `!dryRun`, `publishPlacements` reads existing `"Решение"` cells from the `Площадки` tab, sorts exclude verdicts first then descending `cost`, writes the 10 `PLACEMENT_COLUMNS`, and applies strict dropdown validation (`"Исключить"`, `"Оставить"`) (`pipeline.ts:598-602`, `sheets.ts:40-60,537-652`).
5. `pipeline.ts:609-619` collects exclusion candidates where `row.verdict === "exclude"` or sheet `"Решение"` is `"Исключить"`, while marking `keep: true` whenever `row.verdict === "keep"` or sheet `"Решение"` is `"Оставить"`.
6. If any candidates exist, `campaignExcludedSites` reads current campaign `ExcludedSites`, `planExclusions` merges new sites up to `EXCLUDED_SITES_LIMIT` (`1000`), and when `placements.apply && !dryRun`, `updateExcludedSites` writes the updated list through `withHistory` (`placements.ts:8,216-246`, `pipeline.ts:620-650`, `server.ts:470-478`).

### Built-in Templates

| Template (`placements.template`) | Rules applied | Source |
|---|---|---|
| `"safe"` (default) | `costNoConv`: cost `>= 300` ₽ with `0` conversions | `placements.ts:27-30`, `model.ts:130` |
| `"apps-and-games"` | `pattern`: `^com\.\|^ru\.\|\.apk$\|game\|games\|vpn\|dsp`; `highCtr`: CTR `>= 10%` at `>= 100` impressions | `placements.ts:23,32-38` |
| `"strict"` | All rules from `"apps-and-games"` + `costNoConv` (`>= 300` ₽) + `lowCtr` (CTR `<= 0.1%` at `>= 1000` impressions) | `placements.ts:40-48` |

### Failure behavior

- If `placementsReport` returns 0 rows (`raw.length === 0`), the stage finishes with `status: "skipped"` and `"no network placements"` (`pipeline.ts:581-590`).
- If `candidates` exceed Direct's `1000` item cap per campaign, `planExclusions` stops adding at `1000`, increments `overflow` (`placements.ts:216-242`), and records `<N> over limit` in `firstError` (`pipeline.ts:655-660`).
- Stage errors are caught by `runStage("placements", false, ...)` so `night-export` finishes as `"amber"` rather than failing the whole run (`pipeline.ts:303-304,575`).

## Business rules

- **Keep always overrides exclude**: `keep` rules (including `profile.site` domain and `keep:` passport lines) are checked before deny rules (`placements.ts:171-186`), and `"Оставить"` in the sheet sets `keep: true` in `planExclusions`, preventing exclusion even if a deny rule fired (`pipeline.ts:614`, `placements.ts:237-238`).
- **Case-insensitive deduplication**: `planExclusions` normalizes hostnames by `trim().toLowerCase()` against existing `ExcludedSites` (`placements.ts:214-244`).
- **1000-site Direct limit**: `EXCLUDED_SITES_LIMIT = 1000` per campaign (`placements.ts:8`).

## Public API or commands

- Runs as stage `placements` inside `night-export` (`pipeline.run`, `pipeline.preview`, or `bb direct-queries pipeline run <project>`). See [API Reference](../api.md).

| Export | Location | Purpose |
|---|---|---|
| `BUILTIN_TEMPLATES`, `EXCLUDED_SITES_LIMIT` | `placements.ts:8,25-49` | Built-in placement rule sets and Direct cap |
| `resolveTemplate`, `evaluatePlacements`, `planExclusions` | `placements.ts:72-88,141-201,216-246` | Rule compilation, placement scoring, and exclusion planning |
| `PLACEMENT_TAB`, `PLACEMENT_COLUMNS` | `sheets.ts:38,40-51` | Google Sheet tab name and column headers |

## Gotchas

- `resolveTemplate` compiles `exclude: <regex>` and `keep: <regex>` directly with `new RegExp(rule.match, "i")` (`placements.ts:149`); an invalid regex in `profile.placement_rules` throws and fails the optional `placements` stage.
- Only `night-export` (`PIPELINE_NIGHT_STAGES`, `model.ts:192-203`) runs the `placements` stage; `pipelineJobs` creates no standalone `placements` job (`model.ts:224-317`).

<!-- lane-pilot:backlinks -->
## Referenced by

- [Architecture](../architecture.md)
- [Night Pipeline, Judge, SERP, and Scheduler](night-pipeline.md)
- [Direct Queries — Overview](../overview.md)
