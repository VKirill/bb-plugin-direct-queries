---
title: Data Model
type: data-model
created: 2026-11-18
updated: 2026-11-18
status: active
confidence: high
tags: [sqlite, kv-storage, schema, migrations]
sources:
  - db.ts
  - model.ts
  - runner.ts
  - history.ts
  - server.ts
  - pipeline.ts
  - bids.ts
  - judge.ts
  - serp.ts
  - negatives.ts
  - weekly-tree.ts
  - direct.ts
  - host.ts
  - jobscript.ts
  - keyword-growth.ts
  - ledger.ts
  - sheets.ts
  - yandex-oauth.ts
---

# Data Model

Persistent state lives in eight SQLite tables created via `bb.storage.database()` and `MIGRATIONS` (`db.ts:4-91`, `server.ts:495-496`), plus `projects`, `settings`, and `run:` JSON keys in `bb.storage.kv` (`server.ts:494`, `runner.ts:155-170`).

## Schema Overview

```mermaid
erDiagram
  accounts {
    TEXT id PK
    TEXT login
    INTEGER is_agency
    TEXT source
    TEXT ohmy_label
    INTEGER expires_at
  }
  oauth_states {
    TEXT state PK
    INTEGER created_at
  }
  queries {
    TEXT project_id PK
    TEXT day PK
    INTEGER campaign_id PK
    INTEGER ad_group_id PK
    TEXT query PK
    REAL cost
  }
  judgements {
    TEXT project_id PK
    INTEGER campaign_id PK
    TEXT query_norm PK
    TEXT status
    REAL score
  }
  feedback {
    TEXT project_id PK
    TEXT query PK
    TEXT campaign PK
    TEXT day PK
    TEXT decision
  }
  cache {
    TEXT ns PK
    TEXT key PK
    TEXT value
    INTEGER expires_at
  }
  change_history {
    INTEGER id PK
    TEXT at
    TEXT account_id
    TEXT source
    TEXT object_type
    TEXT object_id
    TEXT field
  }
  bid_state {
    TEXT project_id PK
    INTEGER keyword_id PK
    TEXT day
    INTEGER since_impressions
    REAL since_weighted
  }
```

Sources: `db.ts:5-90`.

## SQLite Tables

### `accounts`

Stores connected Yandex OAuth and OhMySEO Direct `accounts` (`db.ts:5-14,62-63`).

| Column | Type | Meaning |
|---|---|---|
| `id` | `TEXT` PK | Primary key (`db.ts:6`): Yandex `info.id` or `randomUUID()` (`server.ts:773`), or `"ohmy:"` label (`server.ts:823`) |
| `login` | `TEXT` | Yandex account `login` (`db.ts:7`, `server.ts:774,826`) |
| `display_name` | `TEXT` | Human `displayName` (`db.ts:8`, `server.ts:775,827`) |
| `is_agency` | `INTEGER` | `1` when `agencyClients()` succeeds during OAuth callback, else `0` (`db.ts:9`, `server.ts:764-770,828`) |
| `access_token` | `TEXT` | Yandex OAuth `accessToken`; empty string for OhMySEO (`db.ts:10`, `server.ts:777,829`) |
| `refresh_token` | `TEXT` | Yandex OAuth `refreshToken`; empty string for OhMySEO (`db.ts:11`, `server.ts:778,830`) |
| `expires_at` | `INTEGER` | Epoch ms `expiresAt` (`db.ts:12`, `yandex-oauth.ts:78`), or `0` on `ohmyseoImport` (`server.ts:831`) |
| `created_at` | `INTEGER` | Epoch ms `createdAt` when first inserted (`db.ts:13`, `server.ts:780,832`) |
| `source` | `TEXT` | `"yandex"` (default) or `"ohmyseo"` (`db.ts:62,177`) |
| `ohmy_label` | `TEXT` | OhMySEO account `ohmyLabel` (`db.ts:63`, `server.ts:834`) |

- **Invariants**: `publicAccount` strips `accessToken`, `refreshToken`, and `ohmyLabel` before returning rows to UI/RPC (`db.ts:452-468`, `server.ts:981`).
- **Readers & writers**: Written by `upsertAccount` during OAuth callback (`server.ts:772`), `ohmyseoImport` (`server.ts:824`), and `ensureFresh` / `saveAccount` token refresh (`server.ts:293-318,700`); deleted by `removeAccount` via `accounts.remove` (`db.ts:217-219`, `server.ts:982`); read by `getAccount` and `listAccounts` (`db.ts:208-215`).

### `oauth_states`

Holds short-lived CSRF tokens in `oauth_states` for the Yandex OAuth flow (`db.ts:15-18`).

| Column | Type | Meaning |
|---|---|---|
| `state` | `TEXT` PK | Random UUID `state` generated per `/oauth/start` redirect (`db.ts:16`, `server.ts:735-736`) |
| `created_at` | `INTEGER` | Epoch ms `createdAt` when `putOauthState` runs (`db.ts:17,221-223`, `server.ts:736`) |

- **Invariants & cleanup**: `consumeOauthState` always deletes the row on lookup and returns `true` only when `now - created_at <= maxAgeMs` (`10 * 60 * 1000` ms) (`db.ts:225-237`, `server.ts:754`).
- **Readers & writers**: Written by `putOauthState` (`server.ts:736`), consumed once by `consumeOauthState` (`server.ts:754`).

### `queries`

Caches per-project daily Direct search-query performance rows (`db.ts:19-33`).

| Column | Type | Meaning |
|---|---|---|
| `project_id` | `TEXT` PK | Project id (`db.ts:20`), mapped from `projectId` in `toQueryRows` (`pipeline.ts:164-166`) |
| `day` | `TEXT` PK | Report date `YYYY-MM-DD` (`db.ts:21`, `pipeline.ts:167`) |
| `campaign_id` | `INTEGER` PK | Direct `campaignId` (`db.ts:22`, `pipeline.ts:168`) |
| `campaign` | `TEXT` | Direct `CampaignName` (`db.ts:23`, `pipeline.ts:169`) |
| `ad_group_id` | `INTEGER` PK | Direct `adGroupId` (`db.ts:24`, `pipeline.ts:170`) |
| `query` | `TEXT` PK | Raw search `Query` string (`db.ts:25`, `pipeline.ts:171`) |
| `impressions` | `REAL` | Impression count (`db.ts:26`, `pipeline.ts:172`) |
| `clicks` | `REAL` | Click count (`db.ts:27`, `pipeline.ts:173`) |
| `cost` | `REAL` | Spend in rubles (`db.ts:28`, `pipeline.ts:174`; `returnMoneyInMicros` `"false"` in `direct.ts:373`) |
| `avg_impression_position` | `REAL` | `avgImpressionPosition` or `NULL` (`db.ts:29`, `pipeline.ts:175`) |
| `avg_click_position` | `REAL` | `avgClickPosition` or `NULL` (`db.ts:30`, `pipeline.ts:176`) |
| `conversions` | `REAL` | Conversion count (`db.ts:31`, `pipeline.ts:177`) |

- **Invariants**: `replaceQueries` atomically deletes `(project_id, day)` and inserts the new batch in one SQLite transaction (`db.ts:259-287`).
- **Readers & writers**: Written via `saveQueries` (`replaceQueries`) after `searchQueryReport` (`pipeline.ts:327-334`); read via `loadQueries` (`listQueries`) during catch-up reuse (`pipeline.ts:318`).

### `judgements`

Stores the latest query relevance verdict per project, campaign, and normalized query (`db.ts:34-44`).

| Column | Type | Meaning |
|---|---|---|
| `project_id` | `TEXT` PK | Project id (`db.ts:35`), written from `project.id` (`pipeline.ts:396`) |
| `campaign_id` | `INTEGER` PK | Direct `campaignId` (`db.ts:36`, `pipeline.ts:397`) |
| `query_norm` | `TEXT` PK | Normalized query via `normQuery` (`db.ts:37`, `pipeline.ts:50,398`) |
| `status` | `TEXT` | Verdict: `"релевантен"`, `"нерелевантен"`, or `"проверить"` (`db.ts:38`, `judge.ts:71,467-468`) |
| `score` | `REAL` | 0–100 relevance `score` (`Math.round(relevance.score * 50)`) or `null` for manual feedback (`db.ts:39`, `judge.ts:416,466`) |
| `reason` | `TEXT` | Explanation `reason` (`"решение клиента"`, `"перенос решения клиента по близкому примеру"`, or empty) (`db.ts:40`, `judge.ts:417,485`) |
| `judge` | `TEXT` | Backend or source (`"gemini"`, `"typesafe"`, or `decisionSource`) (`db.ts:41`, `pipeline.ts:402`) |
| `judged_at` | `INTEGER` | Epoch ms `judgedAt` (`db.ts:42`, `pipeline.ts:403`) |

- **Status values & transitions**:

| Status | Produced by | Condition | Source |
|---|---|---|---|
| `"нерелевантен"` | `judgeQueries` | Manual `"minus"` feedback (`manual`), or `unrelated >= 0.8` | `judge.ts:397-404,468` |
| `"релевантен"` | `judgeQueries` | Manual `"keep"` feedback, `direct >= 0.65`, or `client_analogy` (`positiveSimilarity >= 0.8` and `same_target >= 0.65`) | `judge.ts:397-404,468,477-482` |
| `"проверить"` | `judgeQueries` | All other queries | `judge.ts:397,468` |

- **Readers & writers**: Upserted by `saveJudgements` (`upsertJudgements`, `pipeline.ts:394-405`); read by `loadJudgements` (`listJudgements`, `pipeline.ts:369`) to skip re-judging when every query in a run already exists in `judgements`.

### `feedback`

Caches client sheet decisions pulled from the `"Решения клиента"` column (`db.ts:45-54`, `sheets.ts:461-482`).

| Column | Type | Meaning |
|---|---|---|
| `project_id` | `TEXT` PK | Project id (`db.ts:46`), written from `project.id` (`pipeline.ts:345`) |
| `query` | `TEXT` PK | Search `query` text (`db.ts:47`, `sheets.ts:473`) |
| `campaign` | `TEXT` PK | `campaign` cell string, possibly `" \| "`-joined (`db.ts:48`, `sheets.ts:474`, `keyword-growth.ts:183`) |
| `day` | `TEXT` PK | Sheet tab date `YYYY-MM-DD` from `tab.title` (`db.ts:51`, `sheets.ts:477`) |
| `decision` | `TEXT` | `"minus"` (from `"В минус"`) or `"keep"` (from `"Оставить"`) (`db.ts:49`, `sheets.ts:475`) |
| `comment` | `TEXT` | Client `comment` text (`db.ts:50`, `sheets.ts:476`) |
| `pulled_at` | `INTEGER` | Epoch ms `pulledAt` (`db.ts:52`, `pipeline.ts:343`) |

- **Readers & writers**: Atomically replaced per project by `saveFeedback` / `replaceFeedback` during `feedback` stage (`pipeline.ts:353`, `db.ts:333-346`); read by `loadFeedback` (`listFeedback`) in `night-export` (`pipeline.ts:362`) and `runKeywordGrowth` (`keyword-growth.ts:172`).

### `cache`

General-purpose namespaced JSON `cache` with optional TTL expiration (`db.ts:55-61`).

| Column | Type | Meaning |
|---|---|---|
| `ns` | `TEXT` PK | Cache namespace string (`db.ts:56`) |
| `key` | `TEXT` PK | Cache `key` within namespace (`db.ts:57`) |
| `value` | `TEXT` | `JSON.stringify(value)` payload (`db.ts:58,440`) |
| `expires_at` | `INTEGER` | Epoch ms `expiresAt`, or `null` for permanent (`db.ts:59,435`) |

Namespaces in use:

| `ns` | TTL | Key / Meaning | Reader & Writer |
|---|---|---|---|
| `"judge"` | `null` | `judge2\t<normQuery>\t<normCampaign>` — cached `JudgeResult` via `cachePort` | `server.ts:351,377,393,580`, `judge.ts:421,449` |
| `"serp"` | `null` | `serpKey` (`serp\t...`) for `SerpEntry` and `dKey` (`decision\t...`) via `cachePort` | `server.ts:368`, `serp.ts:161-162,210,242` |
| `"neg"` | `null` | `NEGATIVE_PHRASE_VERSION\t<query>` — `PhraseSuggestion` via `cachePort` | `server.ts:395`, `negatives.ts:235-236` |
| `"analytics"` | 30 min | JSON `[accountId, clientLogin, from, to, goals]` cached by `analyticsFor` | `server.ts:712-726` |
| `"weekly-tree"` | `null` | `<projectId>:<date>:<cacheScope>` for settled days (`SETTLE_DAYS`) via `cachePort` | `server.ts:456`, `weekly-tree.ts:287-305` |
| `"changeSnap"` | `null` | `snapKey` (`<accountId>\|<clientLogin>\|<objectType>\|<objectId>`) snapshots | `history.ts:141-169` |
| `"changesTs"` | `null` | `cursorKey` Direct changes feed `Timestamp` cursor | `history.ts:569-570,603,803` |

- **Cleanup**: `cacheGet` lazily deletes expired rows when `expires_at <= now` (`db.ts:423-425`); `snapDel` deletes `"changeSnap"` entries for `goneCampaignIds` (`history.ts:160-169,802`).

### `change_history`

Append-only audit log of plugin writes and Direct UI changes (`db.ts:64-80`, index `change_history_account_at` on `(account_id, at)`).

| Column | Type | Meaning |
|---|---|---|
| `id` | `INTEGER` PK | Autoincrement row id (`db.ts:65`) |
| `at` | `TEXT` | ISO-8601 UTC timestamp (`db.ts:66`, `history.ts:233,654`) |
| `account_id` | `TEXT` | Account id (`accountId` in `history.ts:202`, `db.ts:67`) |
| `client_login` | `TEXT` | Agency `clientLogin` or `NULL` (`db.ts:68`, `history.ts:203`) |
| `source` | `TEXT` | `ChangeSource`: `"job"`, `"rpc"`, `"cli"`, `"agent"`, or `"direct"` (`db.ts:69`, `history.ts:5`) |
| `actor` | `TEXT` | `actor` label (e.g. `"bids"`, `"keyword-growth"`, `"direct"`) (`db.ts:70`, `history.ts:205`, `bids.ts:605`, `keyword-growth.ts:321`) |
| `object_type` | `TEXT` | `ChangeObjectType`: `"campaign"`, `"ad_group"`, `"keyword"`, `"shared_set"`, or `"ad"` (`db.ts:71`, `history.ts:7`) |
| `object_id` | `TEXT` | Direct entity `objectId` as string (`db.ts:72`, `history.ts:17`) |
| `campaign_id` | `INTEGER` | Owning `campaignId` (`db.ts:73`, `history.ts:18`) |
| `ad_group_id` | `INTEGER` | Owning `adGroupId` (`db.ts:74`, `history.ts:19`) |
| `field` | `TEXT` | Mutated `field` (`Name`, `NegativeKeywords`, `ExcludedSites`, `NegativeKeywordSharedSetIds`, `Keyword`, `SearchBid`, `modified`) (`db.ts:75`, `history.ts:225-533,692-767`, `bids.ts:610`) |
| `before` | `TEXT` | `jsonOrNull` prior value (`db.ts:76`, `history.ts:38-39`) |
| `after` | `TEXT` | `jsonOrNull` new value (`db.ts:77`, `history.ts:38-39`) |
| `note` | `TEXT` | Optional `note` (`"created"`, `"deleted"`, `"not found"`, or bid reason) (`db.ts:78`, `history.ts:472,524,690,709`, `bids.ts:613`) |

- **Readers & writers**: Written by `recordChange`/`recordChanges` via `withHistory` (`history.ts:213`), `syncDirectChanges` (`history.ts:561,798`), `runBids` (`bids.ts:600`), and `runKeywordGrowth` (`keyword-growth.ts:316`). Read by `listChanges` (`history.ts:109-139`) with keyset `before` cursor `(at, id)` (`history.ts:127-130`).

### `bid_state`

Per-keyword rolling impression and weighted-position accumulator used across 6-hour bid runs (`db.ts:81-90`, `bids.ts:470-492`).

| Column | Type | Meaning |
|---|---|---|
| `project_id` | `TEXT` PK | Project id (`db.ts:82`) |
| `keyword_id` | `INTEGER` PK | Direct `keywordId` (`db.ts:83`) |
| `day` | `TEXT` | Moscow date `YYYY-MM-DD` of last sample (`db.ts:84`, `bids.ts:482-486`) |
| `impressions` | `INTEGER` | Today's latest cumulative `impressions` observed (`db.ts:85`, `bids.ts:489`) |
| `weighted` | `REAL` | Today's latest cumulative `weighted` position sum (`db.ts:86`, `bids.ts:490`) |
| `since_impressions` | `INTEGER` | `sinceImpressions` accumulated since the last applied bid change (`db.ts:87`, `bids.ts:487,597`) |
| `since_weighted` | `REAL` | `sinceWeighted` accumulated since the last applied bid change (`db.ts:88`, `bids.ts:488,598`) |

- **Invariants**: When `memory.day !== day`, `memory.impressions` and `memory.weighted` reset to `0` while `sinceImpressions` and `sinceWeighted` carry over (`bids.ts:482-488`); when a bid change succeeds in Direct, `sinceImpressions` and `sinceWeighted` reset to `0` (`bids.ts:595-599,617-621`). Rejected `setKeywordBids` items keep their counters (`bids.ts:587-599`).

### Cabinet Tables (`src/modules/*/repositories/migrations.ts`)

| Table | Columns | Source |
|---|---|---|
| `clients` | `id`, `name`, `status` (`active\|onboarding\|paused\|archived`), `monthly_budget`, `target_cpa`, `contacts`, `agreements`, `links_json`, `notes`, `profile_json`, `direct_account_id`, `direct_client_login`, `campaign_ids_json`, `campaign_name_contains`, `metrika_account_id`, `metrika_counter_id`, `metrika_goal_ids_json`, `created_at`, `updated_at` | `src/modules/clients/repositories/migrations.ts` |
| `client_projects` | `project_id`, `client_id`, `linked_at` (many-to-one mapping populated from KV `projects` on startup) | `src/modules/clients/repositories/migrations.ts` |
| `client_audit_log` | `id`, `client_id`, `at`, `actor`, `action`, `field`, `before`, `after`, `note` | `src/modules/clients/repositories/migrations.ts` |
| `client_work_logs` | `id`, `client_id`, `at`, `author`, `source`, `category`, `summary`, `details`, `duration_min`, `campaign_ids_json`, `created_at`, `updated_at`, `deleted_at` | `src/modules/worklog/repositories/migrations.ts` |
| `hypotheses` | `id`, `client_id`, `status`, `data` (JSON payload), `created_at`, `updated_at`, `closed_at` | `src/modules/hypotheses/repositories/migrations.ts` |

## BB KV Storage (`bb.storage.kv`)

| Key pattern | Schema / Type | Readers & Writers |
|---|---|---|
| `"projects"` | `Project[]` / `projectSchema` (`model.ts:319-348`) | `projects` / `saveProjects` (`server.ts:632-634`), `ensure` / `loadProjects` (`runner.ts:155,159`), `importConfig` (`server.ts:91`) |
| `"settings"` | `Settings` (`model.ts:355-370`) | `settings` / `settings.save` (`server.ts:635-636,970-975`), `ensure` / `loadSettings` (`runner.ts:156,160`), `importConfig` (`server.ts:92`) |
| `"meta"` | `Meta` (`{ lastTick?, lastMorningDay? }`, `runner.ts:52-55`) | `tick` (`runner.ts:275,347,385-386`) |
| `"run:<projectId>:<jobId>:<day>:<runId>"` | `StoredRun` (`runner.ts:37-50,67-68`) | `loadRuns` / `saveRun` (`runner.ts:162-170,240,266,326,375`), `findRun` / `morningText` (`server.ts:674-679,685-688`) |

`LedgerRow` status lifecycle (`ledgerRowSchema`, `model.ts:372-396`):

| Status | When set | Source |
|---|---|---|
| `"running"` | Initial `markerRow` on `startOne` and updated during `tick` polling for host jobs | `runner.ts:112-115,211,310` |
| `"ok"` | Stage or job completed with exit code `0` and non-empty output | `pipeline.ts:298`, `jobscript.ts:70-71` |
| `"reused"` | Catch-up run `reused` cached `queries` (`night-export`), cached `judgements`, or non-empty host stage `outputs` | `pipeline.ts:321,391`, `jobscript.ts:109` |
| `"no-shows"` | Report or `emptyStops` stage returned 0 rows (or `campaignSelectionEmpty`); sets `DQ_STOP=1` and yields `"grey"` `dayStatus` | `pipeline.ts:324-325,335`, `jobscript.ts:73-75,84`, `ledger.ts:22-36` |
| `"skipped"` | Feature disabled, missing `sheetId`, outside SERP window, empty campaign filter, `skipped` slot, or `isNightExportRunning` | `pipeline.ts:358,419,439,519,572,688`, `runner.ts:371` |
| `"failed"` | Stage threw or exited non-zero (`DQ_STATUS=failed`; `required` failure stops job; optional failure yields `"amber"` `dayStatus`) | `pipeline.ts:303-304`, `jobscript.ts:71,83`, `ledger.ts:22-36` |

## Migrations

`MIGRATIONS` (`db.ts`) runs via `bb.storage.migrate(db, MIGRATIONS)` at plugin startup (`server.ts`) and `applyMigrations(db)` in tests (`db.ts`). It executes the core statements (`accounts`, `oauth_states`, `queries`, `judgements`, `feedback`, `cache`, `ALTER TABLE accounts` for `source` and `ohmy_label`, `change_history`, `change_history_account_at`, `change_history_account_login_at`, `bid_state`) followed by the module migrations: `CLIENT_MIGRATIONS` (`clients`, `client_projects`, `idx_client_projects_client_id`, `client_audit_log`, `idx_client_audit_log_client_at`), `WORKLOG_MIGRATIONS` (`client_work_logs`, `idx_client_work_logs_client_at`), and `HYPOTHESES_MIGRATIONS` (`hypotheses`, `hypotheses_client_status`).

## Ownership

All SQLite tables (`MIGRATIONS` in `db.ts:4-91`) and KV keys (`projects`, `settings`, `run:` in `runner.ts:155-170`, `server.ts:632-641`) belong exclusively to `bb-plugin-direct-queries`. Host-executed legacy runs also write `runDir` directories under `~/.direct-queries/runs/<runId>` (`host.ts:52-53,72-84`, `runner.ts:70-73`).

<!-- lane-pilot:backlinks -->
## Referenced by

- [Night Pipeline, Judge, SERP, and Scheduler](features/night-pipeline.md)
- [Direct Queries — Overview](overview.md)
