---
title: Change History and Direct Sync
type: component
created: 2026-11-18
updated: 2026-12-07
status: active
confidence: medium
tags: [history, audit-log, yandex-direct, echo-suppression]
sources:
  - history.ts
  - direct.ts
  - server.ts
  - db.ts
  - components/history.tsx
  - bids.ts
  - keyword-growth.ts
  - pipeline.ts
---

# Change History and Direct Sync

Records every Yandex Direct mutation made by the plugin or an agent with `before → after` values, and polls Direct's `changes` API hourly to capture manual edits made directly in the Direct UI while suppressing echoes of plugin writes.

## Purpose

Provides an auditable timeline (`change_history` table) across all write sources (`job`, `rpc`, `cli`, `agent`, `direct`) with `clientLogin` and `until` filtering (`history.ts`, `db.ts`). In the Client Card's **Changelog & Work** tab (`src/modules/worklog/`), this stream is merged with `client_audit_log` (panel/dossier edits) and `client_work_logs` (manual/agent work entries with optional `durationMin`) under a «from — to» date range filter and period time summary.

## How it works

1. **Write-through proxy (`withHistory`)**: wraps `DirectClient` write methods (`updateCampaignNegatives`, `updateExcludedSites`, `updateAdGroupNegatives`, `updateAdGroupSharedSets`, `updateKeywords`, `deleteKeywords`, `updateSharedSet`, `addSharedSet`) (`history.ts:187-535`).
2. Before executing each mutation, `withHistory` reads the current state from Direct, compares it against the cached `"changeSnap"` snapshot (recording a `source: "direct"` row if a manual Direct edit happened in between), executes the write, skips items that returned `Errors`, records `source: ctx.origin.source` rows, and updates `"changeSnap"` (`history.ts:225-534`).
3. Direct mutations in `bids.ts:600-614` (`SearchBid`) and `keyword-growth.ts:316-329` (`Keyword` creation) call `recordChange` directly with `source: "job"`.
4. **Hourly Direct sync (`syncDirectChanges`)**: triggered every hour (`"0 * * * *"`, `server.ts:1010-1014`) and on demand by `historySync` RPC (`server.ts:843-909`), enumerating all projects and accounts (expanding agency client logins via `agencyClients()`).
5. On first sync (no `"changesTs"` cursor), `syncDirectChanges` baselines all campaigns, excluded sites, ad groups, and keywords into `"changeSnap"` and stores the server `Timestamp` without emitting `change_history` rows (`history.ts:570-607`).
6. On subsequent syncs, it calls `changes.checkCampaigns(cursor)`, filters campaigns with `SELF` or `CHILDREN` changes, calls `changes.check` (re-asking unprocessed IDs up to 3 times inside `direct.ts:882-905`), fetches modified objects, diffs them against `"changeSnap"`, and emits `source: "direct"` rows (`history.ts:609-768`).
7. **Echo suppression**: before committing `syncDirectChanges` rows, each candidate row is compared against the latest `change_history` row for `(accountId, clientLogin, objectType, objectId, field)`; if a non-`direct` row recorded the exact same `after` value within the last 10 minutes (`ECHO_MS = 600_000` ms), it is counted as `skipped` instead of inserted (`history.ts:550,770-795`).
8. **UI pagination (`HistoryTab`)**: loads `PAGE` (`200`) rows per page (`components/history.tsx:49`) with keyset cursor `{ at, id }`, listens for `"changed"` realtime events (`useRealtime`), pauses auto-reload via `olderLoaded` after `loadOlder` runs, and exposes `"Refresh from Direct"` via `refresh` (`historySync`) (`components/history.tsx:58,132-172`).

### Recorded Sources and Objects

| `source` | `actor` example | Produced by | Source |
|---|---|---|---|
| `"job"` | `"<project.id>/night-export"`, `"bids"`, `"keyword-growth"` | Scheduled or automatic runner jobs | `pipeline.ts:279,683`, `bids.ts:604-605`, `keyword-growth.ts:320-321` |
| `"rpc"` | `"run"`, `"pipeline.run"`, `"pipeline.preview"` | Panel UI RPC calls | `server.ts:959,997,1004` |
| `"cli"` | `"run"`, `"pipeline run"` | `bb direct-queries` CLI without `--actor` | `server.ts:1094,1113` |
| `"agent"` | `<actor>` from `--actor <name>` | CLI invoked with `--actor` | `server.ts:1093,1112` |
| `"direct"` | `"direct"` | `syncDirectChanges` (`direct`) or pre-write drift via `entry` in `withHistory` | `history.ts:187-207,243,561,670` |

### Failure behavior

- If a Direct write inside `withHistory` (`updateCampaignNegatives`, etc.) throws, no `change_history` rows or snapshot updates are committed (`history.ts:225-260`).
- If Direct returns per-item `Errors` on an element in `UpdateResults`/`DeleteResults`, `withHistory` omits the plugin row for that element (`history.ts:182-185,248-254`).
- If `changes.check` still has `Unprocessed` IDs after 3 asks (`direct.ts:882-907`), `syncDirectChanges` throws `changes.check left <N> objects unprocessed` without advancing the `"changesTs"` cursor or modifying snapshots (`history.ts:621-627,796-805`).
- In `runHistorySync`, per-account or per-client failures are isolated into `results[i].error` (masked to 400 chars) so other accounts still sync (`server.ts:843-905`).

## Business rules

- **All campaign states scanned**: both `withHistory.updateCampaignNegatives` and `syncDirectChanges` pass `ALL_CAMPAIGN_STATES` (`ON`, `SUSPENDED`, `OFF`, `ENDED`, `ARCHIVED`, `CONVERTED`) so changes on paused or archived campaigns are still tracked (`history.ts:229,574,636`).
- **Cursor atomicity**: `syncDirectChanges` writes `change_history` rows, `"changeSnap"` updates, deleted campaign snapshot removals, and the new `"changesTs"` cursor inside a single SQLite transaction (`history.ts:797-805`).
- **Keyset pagination**: `listChanges` orders by `at DESC, id DESC` and paginates with `(at < ? OR (at = ? AND id < ?))` (`history.ts:109-136`).

## Public API or commands

- `history` and `historySync` RPCs and `bb direct-queries history` CLI are documented in [API Reference](../api.md).

| Export | Location | Purpose |
|---|---|---|
| `recordChange`, `recordChanges`, `listChanges` | `history.ts:60-71,109-139` | Direct SQLite write and paginated query helpers |
| `withHistory` | `history.ts:187-535` | `DirectClient` proxy recording plugin mutations and pre-write drift |
| `syncDirectChanges` | `history.ts:561-807` | Baseline snapshotter and incremental Direct changes sync |

## Gotchas

- `withHistory` wraps negative, shared-set, keyword text/delete, and `ExcludedSites` writes, whereas `bids.ts` (`setKeywordBids`) and `keyword-growth.ts` (`addKeywords`) call `recordChange` directly (`bids.ts:600`, `keyword-growth.ts:316`).
- Direct's `changes.check` does not return granular diffs for modified ads (`AdIds`), so `syncDirectChanges` records `objectType: "ad", field: "modified", before: null, after: null` (`history.ts:766-768`).
- Shared sets added or modified outside the plugin are not polled by `syncDirectChanges` (`history.ts:634-768` only inspects `CampaignIds`, `AdGroupIds`, and `AdIds` from `changes.check`).
- `HistoryTab` sets `olderLoaded.current = true` (`components/history.tsx:146`) to pause `useRealtime("changed", onChanged)` auto-reloading (`components/history.tsx:158-161`) until `load` resets it on filter change or `refresh` (`components/history.tsx:84-87,170`).

<!-- lane-pilot:backlinks -->
## Referenced by

- [Architecture](../architecture.md)
- [Negatives, Phrase Suggestion, and Shared Libraries](negatives-and-library.md)
- [Direct Queries — Overview](../overview.md)
