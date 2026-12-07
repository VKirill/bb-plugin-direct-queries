---
title: API, RPC, HTTP, Host, and CLI Reference
type: component
created: 2026-11-18
updated: 2026-11-18
status: active
confidence: low
tags: [api, rpc, http, cli, host]
sources:
  - server.ts
  - host.ts
  - model.ts
  - components/plugin-id.ts
---

# API, RPC, HTTP, Host, and CLI Reference

All external interfaces exposed by `bb-plugin-direct-queries`: 24 plugin RPC methods (`rpcContract`), 2 HTTP routes, 4 Host Agent RPC methods (`hostContract`), and 11 `bb direct-queries` CLI subcommands.

## Purpose

The plugin communicates with its React UI (`app.tsx`), BB host runtime, BB Host Agents, and operators through four typed entry surfaces defined in `server.ts` and `host.ts`.

## How it works

1. The plugin server registers `rpcContract` handlers across four `bb.rpc.register` calls (`server.ts:141-257,804,911,916,921,925`).
2. Mutating and read-consistent RPC and CLI handlers pass through `serial(...)` to serialize KV and SQLite state access (`server.ts:622-630,912-1014`).
3. HTTP routes mount under `/api/v1/plugins/<pluginId>/http/...` for Yandex OAuth (`server.ts:261,730-791`, `components/plugin-id.ts:7-9`).
4. For non-pipeline projects (`!project.pipeline`), the server calls the BB Host Agent over `hostContract` (`server.ts:504-515`, `host.ts:21-50`).
5. Operators and AI agents invoke the `direct-queries` CLI registered via `bb.cli.register` (`server.ts:1016-1340`).

### Modes and Surfaces

| Surface | Transport | Auth / Scope | Source |
|---|---|---|---|
| Plugin RPC (`rpcContract`) | BB plugin RPC | Panel UI & authenticated BB callers | `server.ts:141-257` |
| HTTP (`/oauth/start`) | HTTP GET | `auth: "local"` (logged-in BB user) | `server.ts:730-745` |
| HTTP (`/oauth/callback`) | HTTP GET | `auth: "none"` + 10-min `consumeOauthState` check | `server.ts:747-791` |
| Host RPC (`hostContract`) | BB host client | Host agent `hostId` | `host.ts:21-50`, `server.ts:504-515` |
| CLI (`bb direct-queries`) | BB CLI | Local operator / agent (`--actor`) | `server.ts:1016-1340` |

### Failure behavior

- Zod input validation failures on RPC reject before reaching handlers (`server.ts:141-257`).
- Missing project/job/run/account throws `"projectMissing"`, `"jobMissing"`, `"pipelineMissing"`, `"runMissing"`, or `"accountMissing"` (`server.ts:653,661-662,698,945,949,963,965`).
- Invalid OAuth state returns HTTP `400` `"Invalid or expired OAuth state"` (`server.ts:754-756`).
- CLI errors return `{ exitCode: 1, stderr: message }` (`server.ts:1336-1338`), with Zod errors formatted as `path: message` lines for `import` and `passport set` (`server.ts:1207-1212,1254-1261`).

## Business rules

- **Serialized queue**: `overview`, `ledger.list`, `run`, `projects.save`, `projects.setEnabled`, `passportGet`, `passportSet`, `pipeline.run`, `pipeline.preview`, `history`, `historySync`, and CLI `status`/`run`/`pipeline`/`passport` execute inside `serial(...)` (`server.ts:911-1006,1076-1264`).
- **Preview is always dry-run**: `pipeline.preview` passes `dryRun = true` to `runner.start` (`server.ts:1000-1006`).
- **Host tail guard**: `stage.tail` returns `{ out: "", err: "" }` for built-in pipeline projects (`server.ts:961-967`).
- **Origin tagging**: RPC `run` tags history with `{ source: "rpc", actor: "run" }` (`server.ts:959`); `pipeline.run` and `pipeline.preview` tag `"pipeline.run"` and `"pipeline.preview"` (`server.ts:996-1005`); CLI uses `"agent"` when `--actor <name>` is given and `"cli"` otherwise (`server.ts:1092-1094,1111-1113`).

## Public API and Commands

### Plugin RPC Methods (`rpcContract`)

Grouped by functional area (`server.ts:141-257`):

#### Accounts and Secrets

| Method | Input | Output | Caller | Source |
|---|---|---|---|---|
| `accounts.list` | `null` | `accountPublicSchema[]` | Accounts, Analytics, History, PipelineForm | `server.ts:191,981` |
| `accounts.remove` | `{ accountId }` | `boolean` | AccountsTab | `server.ts:192,982` |
| `accounts.clients` | `{ accountId }` | `{ Login, ClientInfo? }[]` | Accounts, Analytics, PipelineForm | `server.ts:193-196,983-986` |
| `accounts.campaigns` | `{ accountId, clientLogin? }` | Direct `Campaign[]` | PipelineForm | `server.ts:197-200,987-990` |
| `ohmyseoAccounts` | `null` | `ohmyseoAccountSchema[]` | AccountsTab | `server.ts:211,805-814` |
| `ohmyseoImport` | `{ labels: string[] }` | `{ imported: string[] }` | AccountsTab | `server.ts:212-215,815-840` |
| `oauth.redirectUri` | `null` | `{ uri: string }` | AccountsTab | `server.ts:216,991` |
| `secrets.status` | `null` | `Record<string, boolean>` | KeysPanel | `server.ts:217-220,992` |

#### Projects, Passport, and Settings

| Method | Input | Output | Caller | Source |
|---|---|---|---|---|
| `projects.list` | `null` | `Project[]` | Projects tab | `server.ts:146,927-930` |
| `projects.save` | `{ project, clientId? }` | `Project` | PipelineForm, ProjectJson | `server.ts` |
| `projects.setEnabled` | `{ projectId, jobId?, enabled }` | `boolean` | Projects tab | `server.ts:148-155,940-954` |
| `passportGet` | `{ projectId }` | `{ passport, completeness }` | External / agents | `server.ts:156-159,917` |
| `passportSet` | `{ projectId, passport }` | `{ passport, completeness }` | External / agents | `server.ts:160-163,918` |
| `settings.get` | `null` | `Settings` | SettingsTab | `server.ts:188,969-972` |
| `settings.save` | `Settings` | `Settings` | SettingsTab | `server.ts:189,973-976` |

#### Runs, Pipeline, Analytics, and History

| Method | Input | Output | Caller | Source |
|---|---|---|---|---|
| `overview` | `{ days?: 1..90 }` (default `7`) | 7-day project/job grid | Dashboard | `server.ts:142-145,926` |
| `ledger.list` | `{ projectId, day?, limit?: 1..1000 }` | `LedgerRow[]` | RunPanel, PipelineForm | `server.ts:164-171,955-956` |
| `run` | `{ projectId, jobId, day? }` | `{ runId, day }` | Dashboard Rerun | `server.ts:172-179,957-960` |
| `stage.tail` | `{ runId, stageId, lines?: 1..200 }` | `{ out, err }` | Host log inspection | `server.ts:180-187,961-968` |
| `pipeline.run` | `{ projectId, day?, dryRun? }` | `{ runId, day }` | RPC callers | `server.ts:221-228,993-999` |
| `pipeline.preview` | `{ projectId, day? }` | `{ runId, day }` | PipelineForm dry-run | `server.ts:229-232,1000-1006` |
| `morning.preview` | `null` | `{ text }` | SettingsTab | `server.ts:190,977-980` |
| `analytics` | `{ accountId, clientLogin?, clientId?, from, to, goals? }` | `{ goals, summary, recommendations, goalNames? }` | AnalyticsTab | `server.ts` |
| `history` | `{ accountId?, clientLogin?, since?, until?, campaignIds?, targets?, source?, limit?: 1..1000, before? }` | `changeRowSchema[]` | HistoryTab | `server.ts` |
| `historySync` | `{ accountId? }` | `{ results: [...] }` | HistoryTab Refresh | `server.ts:243-256,913` |

### HTTP Routes

| Method | Path | Auth | Caller | Purpose | Source |
|---|---|---|---|---|---|
| `GET` | `/oauth/start` | `local` | AccountsTab "Sign in with Yandex" link | Creates `oauth_states` entry and 302-redirects to `oauth.yandex.ru/authorize` | `server.ts:730-745`, `components/plugin-id.ts:7-9` |
| `GET` | `/oauth/callback` | `none` | Yandex OAuth redirect | Validates state, exchanges code, probes `agencyClients()`, saves account | `server.ts:747-791` |

Note: Secrets are saved from the UI directly to BB's plugin settings endpoint `PUT /api/v1/plugins/<pluginId>/settings` (`components/plugin-id.ts:11-17`), not a custom plugin route.

### Host Agent RPC (`hostContract`)

| Method | Input | Output | Purpose | Source |
|---|---|---|---|---|
| `start` | `{ runId, cwd, script }` | `{ pid }` | Writes `~/.direct-queries/runs/<runId>/job.sh` and spawns detached `/bin/sh` | `host.ts:22-29,68-86` |
| `status` | `{ runId }` | `{ alive, exitCode?, stages }` | Checks `pid` liveness, reads `exit`, parses `stages.jsonl` | `host.ts:30-37,88-122` |
| `tail` | `{ runId, stageId, lines }` | `{ out, err }` | Reads last `lines` (1–200, default 50) of `<stageId>.out`/`.err` | `host.ts:38-45,124-134` |
| `notify` | `{ command, text }` | `{ exitCode }` | Writes temp `message.md`, replaces `{file}`, runs `/bin/sh -c` (60s timeout) | `host.ts:46-49,136-147` |

### CLI Commands (`bb direct-queries`)

| Command | Usage | Purpose | Source |
|---|---|---|---|
| `status` | `bb direct-queries status [--json]` | Prints 7-day per-job status grid | `server.ts:1021-1024,1075-1086` |
| `run` | `bb direct-queries run <project> <job> [--date YYYY-MM-DD] [--actor <name>]` | Runs one job immediately (real run, no `--dry-run`) | `server.ts:1026-1029,1087-1099` |
| `pipeline` | `bb direct-queries pipeline run <project> [--date YYYY-MM-DD] [--dry-run] [--actor <name>]` | Runs `night-export` with optional dry-run | `server.ts:1056-1059,1100-1125` |
| `enable` | `bb direct-queries enable <project> [job]` | Sets `enabled = true` on project or legacy job | `server.ts:1031-1034,1164-1179` |
| `disable` | `bb direct-queries disable <project> [job]` | Sets `enabled = false` on project or legacy job | `server.ts:1036-1039,1164-1179` |
| `morning` | `bb direct-queries morning [--dry-run\|--send]` | Prints or sends yesterday's morning summary | `server.ts:1041-1044,1180-1195` |
| `import` | `bb direct-queries import <file>` | Upserts projects by `id` and replaces `settings` if present | `server.ts:72-94,1046-1049,1196-1215` |
| `export` | `bb direct-queries export` | Outputs `{ projects, settings }` JSON | `server.ts:1051-1054,1216-1222` |
| `passport` | `bb direct-queries passport get <project> [--json]` \| `set <project> --file <path>` | Inspects completeness or replaces `pipeline.profile` | `server.ts:1223-1277` |
| `stats` | `bb direct-queries stats <account> --from YYYY-MM-DD --to YYYY-MM-DD [--client-login L] [--client <id>] [--goals id,id] [--json]` | Prints account spend, clicks, conversions, CPA, and recommendations | `server.ts` |
| `history` | `bb direct-queries history [<account>] [--client-login L] [--since YYYY-MM-DD] [--until YYYY-MM-DD] [--json]` | Pages through all matching `change_history` rows | `server.ts` |
| `client` | `bb direct-queries client list\|brief\|work\|hypothesis ...` | Lists clients, prints structured agent brief, logs work (`--minutes`), or manages hypotheses | `src/modules/clients/`, `server.ts` |

### Cabinet RPC Groups (`server.ts` + `src/modules/`)

- **`clients.*`**: `clients.list`, `clients.get`, `clients.save`, `clients.linkProject`, `clients.unlinkProject`, `clients.audit`, `clients.portfolio`, `clients.summary`, `clients.brief`.
- **`worklog.*` / `changelog.*`**: `worklog.list`, `worklog.add`, `worklog.update`, `worklog.remove`, `changelog.list` (merges Direct `change_history`, `client_audit_log`, and `client_work_logs` with `from`/`to` range and `durationMin` summary).
- **`hypotheses.*`**: `hypotheses.list`, `hypotheses.get`, `hypotheses.save`, `hypotheses.snapshot`, `hypotheses.close`, `hypotheses.setMetrics`.
- **`metrika.*`**: `metrika.counters`, `metrika.goals`, `metrika.summary` (read-only Yandex Metrika API via Yandex OAuth `metrika:read`).

## Gotchas

- `passport` subcommands work in `bb direct-queries passport get|set` (`server.ts:1223-1277`), even though `passport` is omitted from the `commands` metadata array (`server.ts:1019-1071`) while listed in the `default:` usage string (`server.ts:1333`).
- `enable` and `disable` with a `[job]` argument search `p.jobs` (`server.ts:1173`), not `pipelineJobs(p)`; built-in pipeline jobs are toggled via their `pipeline.<feature>.enabled` flags instead (`model.ts:224-317`).
- `run` CLI does not support `--dry-run`; only `pipeline run` accepts `--dry-run` (`server.ts:1087-1125`).

<!-- lane-pilot:backlinks -->
## Referenced by

- [Accounts, Direct Transports, and Secrets](features/accounts-and-auth.md)
- [Analytics, Statistics Sheet, and Weekly Spend Tree](features/analytics-and-sheets.md)
- [Search Bids and Keyword Growth](features/bids-and-growth.md)
- [Change History and Direct Sync](features/change-history.md)
- [Negatives, Phrase Suggestion, and Shared Libraries](features/negatives-and-library.md)
- [Night Pipeline, Judge, SERP, and Scheduler](features/night-pipeline.md)
- [RSYA Placements Filtering](features/rsya-placements.md)
- [Direct Queries — Overview](overview.md)
