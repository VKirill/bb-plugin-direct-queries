---
title: Architecture
type: architecture
created: 2026-11-18
updated: 2026-12-07
status: active
confidence: high
tags: [architecture, c4, bb-plugin, yandex-direct]
sources:
  - package.json
  - server.ts
  - runner.ts
  - pipeline.ts
  - direct.ts
  - ohmyseo.ts
  - judge.ts
  - serp.ts
  - sheets.ts
  - history.ts
  - host.ts
  - db.ts
  - app.tsx
  - slots.ts
  - secrets.ts
  - bids.ts
  - keyword-growth.ts
  - stats-sheet.ts
  - weekly-tree.ts
  - analytics.ts
  - apply-negatives.ts
  - library.ts
  - negatives.ts
  - placements.ts
  - review.ts
  - ledger.ts
  - jobscript.ts
  - yandex-oauth.ts
  - i18n.ts
  - components/analytics.tsx
  - components/history.tsx
---

# Architecture

The plugin splits into three BB runtime entry points — a React panel (`app.tsx`), a server process (`server.ts`), and an optional host agent (`host.ts`) — backed by BB KV/SQLite storage and external APIs for Yandex Direct, Yandex Metrika (read-only), LLM judging, XMLStock, Google Sheets, and Telegram.

Newer subsystems follow the **Structured Modules** layout under `src/modules/<module>/` (`clients`, `worklog`, `hypotheses`, `metrika`, `automation`, `settings`), while legacy pipeline modules remain at the repository root under the Gradual Migration Policy. See [Clients Cabinet](features/clients-cabinet.md).

## System Context and Containers

```mermaid
C4Container
  title Containers of bb-plugin-direct-queries
  Person(operator, "Operator", "Manages accounts, projects, and reports")
  Container(ui, "Panel UI", "React 19, app.tsx", "6 tabs: Dashboard, Analytics, Projects, Accounts, History, Settings")
  Container(server, "Plugin Server", "Node/TS, server.ts", "RPC, HTTP OAuth, CLI, cron tick & history-sync")
  Container(host, "Host Agent", "Node/TS, host.ts", "Spawns job.sh scripts & notify commands")
  ContainerDb(storage, "BB Storage", "KV + SQLite, db.ts", "Projects, runs, accounts, queries, history, cache")
  System_Ext(direct, "Yandex Direct / OhMySEO", "JSON v5 API or MCP gateway")
  System_Ext(judge, "Decision Judge", "Google gemini-decision-1 & TypeSafe Jev")
  System_Ext(sheets, "Google Sheets & Drive", "Review tabs, placements, stats, weekly tree")
  System_Ext(xmlstock, "XMLStock & Telegram", "SERP top-20 XML & morning notifications")

  Rel(operator, ui, "Uses via BB")
  Rel(ui, server, "Calls RPC & OAuth HTTP")
  Rel(server, storage, "Reads/writes KV & SQLite")
  Rel(server, host, "Dispatches shell jobs & notify")
  Rel(server, direct, "Fetches reports & mutates entities")
  Rel(server, judge, "Scores queries, negatives & bids")
  Rel(server, sheets, "Publishes tabs & pulls decisions")
  Rel(server, xmlstock, "Fetches SERP & sends morning line")
```

Sources: `package.json:20-22`, `app.tsx:57-110`, `server.ts:493-1341`, `host.ts:65-149`, `db.ts:4-91`, `direct.ts:4`, `ohmyseo.ts:4`, `judge.ts:88-90`, `sheets.ts:5-6`, `serp.ts:168`, `server.ts:522`.

## Building Blocks

- **Plugin Server** (`server.ts:493-1341`) — registers HTTP OAuth routes (`server.ts:730-791`), RPC handlers (`server.ts:804-1007`), `tick` and `history-sync` background schedules (`server.ts:1009-1014`), and the `bb direct-queries` CLI (`server.ts:1016-1340`).
- **Runner and Scheduler** (`runner.ts:117-489`, `slots.ts:51-88`, `ledger.ts:22-88`) — polls host jobs, sends the daily morning summary, and starts due or catch-up slots in Moscow time (`Europe/Moscow`). See [Night Pipeline](features/night-pipeline.md).
- **Direct Transport Layer** (`direct.ts:432-1129`, `ohmyseo.ts:153-275`, `yandex-oauth.ts:35-153`) — unified `DirectClient` supporting direct Yandex OAuth HTTP calls and OhMySEO MCP gateway transport. See [Accounts and Auth](features/accounts-and-auth.md).
- **Night Pipeline and Negatives** (`pipeline.ts:236-724`, `judge.ts:219-524`, `serp.ts:145-317`, `negatives.ts:65-298`, `review.ts:127-234`, `library.ts:244-380`, `apply-negatives.ts:372-402`) — search-query judging, SERP review, client review sheet export, feedback import, and multi-level negative keyword application. See [Night Pipeline](features/night-pipeline.md) and [Negatives and Library](features/negatives-and-library.md).
- **RSYA Placements** (`placements.ts:72-246`) — `resolveTemplate`, `evaluatePlacements`, and `planExclusions` for ad-network filtering (`ExcludedSites` updates in `pipeline.ts:626-650`). See [RSYA Placements](features/rsya-placements.md).
- **Bids and Keyword Growth** (`bids.ts:341-668`, `keyword-growth.ts:93-373`) — search keyword bid adjustments along the traffic ladder and promotion of kept queries to keywords. See [Bids and Keyword Growth](features/bids-and-growth.md).
- **Analytics and Reporting Sheets** (`analytics.ts:69-233`, `stats-sheet.ts:430-509`, `weekly-tree.ts:140-327`, `sheets.ts:153-842`) — account KPI aggregation, recommendations, keyword statistics tabs, and weekly spend trees. See [Analytics and Sheets](features/analytics-and-sheets.md).
- **Change History** (`history.ts:60-807`) — write-through proxy (`withHistory`) and hourly Direct changes feed synchronizer (`syncDirectChanges`). See [Change History](features/change-history.md).
- **Panel UI** (`app.tsx:57-404`, `components/*.tsx`) — React UI mounted into BB's `navPanel` slot (`app.tsx:402-404`) with English and Russian localization (`i18n.ts:3-442`).
- **Host Agent** (`host.ts:65-149`) — optional BB host entry executing `job.sh` scripts (`jobscript.ts:88-119`) and notification shell commands (`host.ts:136-147`).

## Key Flows

### Built-in Job Dispatch and Serialized Execution

```mermaid
sequenceDiagram
  participant Cron as BB Schedule (1 min)
  participant Srv as server.ts serial()
  participant Run as runner.ts
  participant Pipe as pipeline.ts / Jobs
  participant Ext as Direct / Judge / Sheets

  Cron->>Srv: tick()
  Srv->>Run: runner.tick()
  Run->>Run: dueSlots(projects, lastTick, now, isSettled)
  Run->>Pipe: startOne() -> jobHandler or pipeline.run
  Pipe->>Ext: Fetch reports, judge, publish, apply
  Ext-->>Pipe: Results / Rejections
  Pipe-->>Run: LedgerRow[]
  Run->>Srv: saveRun(run) in KV
```

Sources: `server.ts:622-630,1009`, `runner.ts:182-242,270-387`, `slots.ts:51-88`, `pipeline.ts:236-665`.

### Night Pipeline and Feedback Loop

```mermaid
sequenceDiagram
  participant Pipe as pipeline.ts
  participant Direct as direct.ts / ohmyseo.ts
  participant Sheets as sheets.ts
  participant Judge as judge.ts
  participant Serp as serp.ts

  Pipe->>Direct: searchQueryReport(day)
  Pipe->>Sheets: pullDecisions(sheetId)
  Pipe->>Judge: judgeQueries(profile, items, feedback)
  Pipe->>Serp: reviewItem(profile, row) [00-06 MSK]
  Pipe->>Sheets: publishDay(sheetId, day, reviewRows)
  Pipe->>Direct: syncLibrary / applyNegatives / updateExcludedSites
```

Sources: `pipeline.ts:308-664`, `judge.ts:397-456`, `serp.ts:229-312`, `sheets.ts:377-482`.

## Invariants

- **Single serialized mutation queue**: All `runner.tick()`, `overview`, `ledger.list`, `run`, `pipeline.run`, `pipeline.preview`, `projects.save`, `projects.setEnabled`, `passportGet`/`passportSet`, `history`, `historySync`, and CLI `run`/`pipeline`/`passport`/`status` calls run through `serial(...)` in `server.ts:622-630` to prevent concurrent KV/SQLite read-modify-write races (`server.ts:912-1014,1076-1264`).
- **One active run per pipeline project**: `startOne` rejects launching a job with `"jobRunning"` when any run for that `project.pipeline` project is still `alive` (`runner.ts:196-197`).
- **Night lock across scheduled jobs**: `library-sync`, `weekly-tree`, and `keyword-growth` check `isNightExportRunning(project.id)` and return `"skipped"` while `night-export` is executing (`pipeline.ts:230-234,686-692`, `weekly-tree.ts:259-261`, `keyword-growth.ts:139-141`).
- **Direct writes gated by `apply` and `dryRun`**: Negative writes (`pipeline.ts:522,710`), RSYA exclusions (`pipeline.ts:620`), bid updates (`bids.ts:582`), and keyword additions (`keyword-growth.ts:297`) never mutate Direct when `dryRun` is true or the job's `apply` flag is false.
- **No campaign budget mutations**: `DirectClient` (`direct.ts:484-1127`) exposes no campaign budget update method; `bids.ts` only updates keyword `SearchBid` (`direct.ts:730-763`, `bids.ts:587-589`).
- **Empty campaign filter never widens scope**: When `campaignIdsFor` resolves a configured filter to `[]`, `campaignSelectionEmpty` aborts report fetching instead of falling back to an unfiltered account report (`pipeline.ts:223-228,324-326`, `direct.ts:917,951,989`).

## Cross-cutting Concerns

- **Authentication and secrets**: Secrets resolve first from BB plugin settings (`bb.settings.define`) and fall back to the `env-catalog` plugin RPC (`secrets.ts:54-102`). OAuth `/oauth/start` requires `auth: "local"` while `/oauth/callback` uses `auth: "none"` guarded by a 10-minute single-use `oauth_states` token (`server.ts:730-791`, `db.ts:225-237`).
- **Observability and secret masking**: Error strings recorded into ledger rows (`runner.ts:59-65`, `pipeline.ts:39-42,155`, `bids.ts:41-46`, `keyword-growth.ts:28-34`, `stats-sheet.ts:54-59`, `weekly-tree.ts:56-61`), history sync errors (`server.ts:879,903`), and UI error banners (`components/analytics.tsx:35-38`) strip `token=`, `key=`, `password=`, `secret=`, and `Bearer ...` substrings and truncate to 200–400 characters.
- **Realtime UI updates**: Server publishes `"changed"` events via `bb.realtime.publish` on account changes (`server.ts:783,838`) and history sync additions (`server.ts:907`); UI tabs subscribe with `useRealtime("changed", ...)` (`app.tsx:69`, `components/history.tsx:161`).
- **Internationalization**: UI detects `"ru"` vs `"en"` from `document.documentElement.lang`, `data-pk-lang`, or Cyrillic sidebar aria-labels, observing DOM mutations live (`i18n.ts:401-442`).

<!-- lane-pilot:backlinks -->
## Referenced by

- [Direct Queries — Overview](overview.md)
