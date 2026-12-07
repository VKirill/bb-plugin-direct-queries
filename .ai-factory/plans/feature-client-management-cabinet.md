<!-- handoff:task:8696b208-0a8e-40bf-98a4-d266fa65bf71 -->
# Implementation Plan: Client management cabinet for «Панель Яндекс Директ»

Branch: feature/client-management-cabinet
Created: 2026-12-07

- Mode: full (branch prepared by Handoff; the planner created no branch or worktree)
- Source conversation: @thread:thr_gnfwd69c3v (continues @thread:thr_2ex95x2izm)

## Original Request

Continue from @thread:thr_2ex95x2izm
продолжай, давай реализовывать, мне затея навится

## Settings

- Testing: yes
- Logging: verbose
- Docs: yes
- Commit strategy: incremental
- Development methodology: implementation-first

Notes on the settings:
- Testing uses offline Vitest only (in-memory SQLite and fakes, no live endpoints).
- Verbose logging is mapped to the project logging policy below; `console.*` stays forbidden in server modules.
- Docs: the mandatory documentation checkpoint is Task 21.
- Roadmap linkage is skipped because `.ai-factory/ROADMAP.md` does not exist.

## Goal

Turn the BB plugin `bb-plugin-direct-queries` into a full-width cabinet for a PPC marketer who runs 2–10+ clients, with historical memory for the owner and AI agents:

1. A first-class **Client** entity with a dossier («поднаготная») on top of the existing `siteProfile` passport; a client works without any automation pipeline.
2. A redesigned UI on official BB components (shadcn/ui + `@bb` registry): exactly **4 top-level screens** («Клиенты», «Пульс автоматики», «Подключения», «Настройки») and a **client card with 5 tabs** («Обзор и поднаготная», «Гипотезы и результаты», «Чейнджлог и работы», «Аналитика и подключения», «Автоматизации»).
3. A unified per-client **changelog** of 3 streams (Direct changes filtered by `clientLogin`, panel settings/dossier audit, manual/agent work entries with optional `durationMin`) with a «от — до» date range and a period summary.
4. A **hypotheses journal** with «до / после» windows, auto snapshots from Direct/Metrika and manual correction.
5. A structured **client brief** for agents (RPC + `bb direct-queries client …` CLI) and an updated `skills/direct-panel/SKILL.md`.
6. **Yandex Metrika (read-only)** as a separate phase: counters, goals, goal names in analytics, basic counter metrics, clear `metrika:read` diagnostics.

## Scope boundaries

**In scope**
- New modules under `src/modules/` (`clients`, `worklog`, `hypotheses`, `metrika`, `automation`, `settings`) and `src/shared/` per `.ai-factory/ARCHITECTURE.md`.
- Append-only SQLite migrations; KV `projects` / `settings` stay where they are.
- Automatic, idempotent migration of every existing KV project into a client (same id/title, copied passport and Direct binding) on start and on reads.
- Additive changes to existing RPC/CLI (optional inputs and outputs only); every existing `bb direct-queries` command keeps its syntax and output.
- Extraction of `Dashboard`, `RunPanel`, `Projects`, `SettingsTab` out of `app.tsx` into module `ui/` folders because `app.tsx` is substantially rewritten (Gradual Migration Policy, «touched legacy files»).
- `ohmyseoAuth` row in `components/keys.tsx` (known gotcha).

**Out of scope**
- Editing Yandex Metrika settings (creating/editing goals, granting access, counter parameters) — read and bind only.
- A full time tracker with monthly hour limits, billing or overtime control.
- Automatic changes of campaign budgets in Yandex Direct.
- Mass refactoring or relocation of unrelated root pipeline modules (`pipeline.ts`, `bids.ts`, `placements.ts`, `judge.ts`, …).
- Installing the release on the live BB hub (separate owner-approved step: GitHub tag + `bb plugin install git:…`).
- Changing the Yandex OAuth application scopes in the Yandex console (owner action outside the repo).

## Project rules that every task must respect

- Structured Modules: `handlers → services → repositories → models`; cross-module imports only via `src/modules/<module>/index.ts`; `models/` never import `node:*`, `fetch`, SQLite, KV or SDK runtime; UI imports only `@get-bb/plugin-sdk/app`, type-only `rpcContract`, models and `@/components/ui/*`.
- Every KV/SQLite mutation from RPC, CLI and cron runs inside `serial(...)` in `server.ts`; module handlers receive `serial` through their deps and never write outside it.
- Direct write invariants are untouched: writes only with `!dryRun` and `apply`; empty campaign selection aborts; `DirectClient` never mutates budgets. New code in this plan performs **no Direct writes at all** (snapshots and briefs are read-only reports).
- Moscow time: day ranges are `Europe/Moscow` calendar days; `now()` is injected into every new service.
- Secrets only via `createSecrets` / `bb env-catalog`; every error string that reaches UI, RPC output, audit rows or CLI output passes through `maskText(...)`. Account tokens never leave the server (use `publicAccount`).
- Keep `en` / `ru` in `i18n.ts` key-identical (`tests/i18n.test.ts`).
- Agent rule: never chain shell commands with `&&`, `||`, `;` — run each verification command separately.
- New SQLite statements are **appended** to `MIGRATIONS` (never reordered or edited), because `bb.storage.migrate` applies them in order.

## Logging policy (verbose, adapted to project rules)

The project forbids a logging library and `console.*` in server modules (`.ai-factory/rules/base.md` → Logging). «Verbose» therefore means:
- Every client/dossier/passport/pipeline/binding/hypothesis/work-entry mutation writes a field-level row to `client_audit` (source, actor, entity, field, before, after, note).
- Every failed external read (Direct report, Metrika API) is returned as a typed, masked error (`maskText(...).slice(0, 400)`) in the RPC/CLI output and, for snapshots, stored in the snapshot `errors[]` field.
- Migration of KV projects records one `client_audit` row per created client (`source: "system"`, `actor: "migrate-projects"`, `entity: "client"`, `field: "created"`, `note: "from project <id>"`).
- UI tests may assert on rendered error banners; no `console.*` in `src/modules/**` except `ui/` dev-only code (none planned).

## Requirements Reconciliation

**Declared authority (highest first):** direct user decisions in the Handoff summary (decisions seq 1 and seq 155) → summary `criteria` / `constraints` / `outOfScope` → `.ai-factory/rules/base.md` and `.ai-factory/ARCHITECTURE.md` → summary `proposals` (non-binding) → current code.

| Decision / rule | Source | Relation | Plan resolution |
|---|---|---|---|
| Client is the main entity; 1 client → 0..N projects; client works without automation | decision seq 1, criterion 3 | agrees with proposal 3 | `client_projects` link table; `projectSchema` refine untouched; a client with 0 projects is valid |
| Dossier fields: status, monthly budget, target CPA, contacts, agreements, links (site, sheet, CRM, chat, folder), Markdown notes over `siteProfile` | decision seq 155 #1, criterion 4 | agrees | `clientSchema` (Task 2); passport stays in `pipeline.profile` for pipeline projects, `client.profile` for clients without a pipeline |
| «Отведённое время» = date range «от — до» + optional `durationMin`, no limits/billing | decision seq 155 #1, outOfScope 2 | agrees | Tasks 6, 17; summary shows totals only |
| Hypothesis «до / после»: auto snapshot (spend, clicks, conversions, CPA, CTR) from Direct and Metrika by button or agent command, manual edit or fully manual | decision seq 155 #2, criterion 6 | agrees | Tasks 7, 9, 11, 17 |
| Separate Direct and Metrika account bindings per client; same account allowed in both | decision seq 155 #3, criterion 3 | agrees | `client.direct` and `client.metrika` are independent fields |
| Metrika through OhMySEO is unknown | summary `unknowns` | refines | Metrika only over Yandex OAuth accounts (`source: "yandex"`); OhMySEO accounts are marked Direct-only (`metrikaUnsupportedSource`) |
| `metrika:read` may be missing in the OAuth app | summary `unknowns` | refines | HTTP 403 → typed `metrikaScope` error with a UI/CLI hint «enable metrika:read in the Yandex OAuth app and reconnect the account»; `/oauth/start` keeps sending no `scope` |
| Existing CLI/RPC keep working | criterion 8, constraint 6 | agrees | only additive optional inputs/outputs; regression tests in Tasks 4, 5, 11 |
| Exactly 4 top-level screens | criterion 1 | conflicts with the current 6 tabs → replaces them | old «Analytics» moves into the client card; old «Change history» becomes a panel inside «Подключения»; old «Projects» becomes the «Автоматизации» tab |

**Behavior combinations that must be covered (one verification each):**

| # | Client state | Direct binding | Metrika binding | Expected behavior | Verified in |
|---|---|---|---|---|---|
| C1 | migrated from a pipeline project | `pipeline.accountId` + `clientLogin` (agency) | none | client id = project id, profile/binding copied, project linked, schedules unchanged | `tests/clients-migration.test.ts` |
| C2 | migrated from a legacy shell-job project (`jobs` + `hostId` + `cwd`, `project.direct`) | from `project.direct.account` (login or id resolved against `accounts`) or none | none | client created, no profile, project linked, `jobsOf` unchanged | `tests/clients-migration.test.ts` (fixture `tests/fixtures/projects.ts`) |
| C3 | new client, no projects | none | none | portfolio row with «нет подключений», changelog shows only audit/work streams, brief has `connections.direct = null` | `tests/clients-service.test.ts`, `tests/client-brief.test.ts` |
| C4 | client with Direct via OhMySEO | `ohmy:<label>` | same account chosen | Metrika binding rejected with `metrikaUnsupportedSource` | `tests/metrika-service.test.ts` |
| C5 | client with Direct via Yandex agency account + `clientLogin` | agency | separate Yandex account + counter | changelog Direct stream filters by `account_id` + `client_login`; goal names from Metrika | `tests/changelog.test.ts`, `tests/analytics-goal-names.test.ts` |
| C6 | client with non-agency Direct account | direct account, no `clientLogin` | same account + counter | Direct stream matches rows with `client_login IS NULL`; Metrika works with the same token | `tests/history.test.ts`, `tests/metrika-service.test.ts` |
| C7 | Metrika token without `metrika:read` | any | Yandex account | HTTP 403 → `metrikaScope` error, masked, UI hint visible | `tests/metrika-client.test.ts`, `tests/client-card-ui.test.tsx` |
| C8 | hypothesis with campaign ids | any | optional | Direct snapshot sums only the listed campaigns; Metrika part added when bound; manual overrides survive a re-snapshot only for fields marked manual | `tests/hypotheses.test.ts` |

**Representative real artifact:** `tests/fixtures/projects.ts` (the production-shaped legacy shell-job projects) is migrated end-to-end in `tests/clients-migration.test.ts`, together with a pipeline project built through `pipelineSchema.parse(...)`.

Meaning preservation: PASS — criteria, constraints, decisions and out-of-scope items were compared one by one with the task texts; obligations («ровно 4 экрана», «без потери», «только режим чтения», «опциональный durationMin») keep their strength and conditions.

## Target data model (shared reference for all tasks)

### SQLite (appended to `MIGRATIONS` in this exact order)

```sql
-- clients module (Task 2)
CREATE TABLE IF NOT EXISTS clients (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, status TEXT NOT NULL,
  data TEXT NOT NULL,            -- JSON: everything except id/title/status/timestamps
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS client_projects (
  project_id TEXT PRIMARY KEY, client_id TEXT NOT NULL, linked_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS client_projects_client ON client_projects (client_id);
CREATE TABLE IF NOT EXISTS client_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT, client_id TEXT NOT NULL, at TEXT NOT NULL,
  source TEXT NOT NULL, actor TEXT NOT NULL, entity TEXT NOT NULL, entity_id TEXT,
  field TEXT NOT NULL, before TEXT, after TEXT, note TEXT
);
CREATE INDEX IF NOT EXISTS client_audit_client_at ON client_audit (client_id, at);
-- history filters (Task 5)
CREATE INDEX IF NOT EXISTS change_history_account_login_at ON change_history (account_id, client_login, at);
-- worklog module (Task 6)
CREATE TABLE IF NOT EXISTS client_work_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, client_id TEXT NOT NULL, at TEXT NOT NULL,
  category TEXT NOT NULL, title TEXT NOT NULL, comment TEXT, duration_min INTEGER,
  source TEXT NOT NULL, actor TEXT NOT NULL, campaign_ids TEXT, change_ids TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS client_work_logs_client_at ON client_work_logs (client_id, at);
-- hypotheses module (Task 7)
CREATE TABLE IF NOT EXISTS hypotheses (
  id TEXT PRIMARY KEY, client_id TEXT NOT NULL, status TEXT NOT NULL,
  data TEXT NOT NULL,            -- JSON: title, idea, changeSummary, ids, windows, conclusion, metrics
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, closed_at TEXT
);
CREATE INDEX IF NOT EXISTS hypotheses_client_status ON hypotheses (client_id, status);
```

Metrika counters/goals are cached in the existing `cache` table (`ns = "metrika"`), so Metrika needs no table.

### Zod models (abridged; exact field names are binding)

```ts
// src/modules/clients/models/client.ts
clientStatusSchema = z.enum(["active", "onboarding", "paused", "archived"]);
clientContactSchema = z.object({ name: z.string().min(1), role: z.string().optional(),
  phone: z.string().optional(), email: z.string().optional(), telegram: z.string().optional(),
  note: z.string().optional() });
clientLinksSchema = z.object({ site: z.string().optional(), sheet: z.string().optional(),
  crm: z.string().optional(), chat: z.string().optional(), folder: z.string().optional(),
  other: z.array(z.object({ label: z.string(), url: z.string() })).default([]) });
directBindingSchema = z.object({ accountId: z.string().min(1), clientLogin: z.string().optional(),
  campaignFilter: z.object({ ids: z.array(z.number().int()).optional(),
    nameContains: z.string().optional() }).optional() });
metrikaBindingSchema = z.object({ accountId: z.string().min(1), counterId: z.number().int().positive(),
  goalIds: z.array(z.number().int().positive()).optional() });
clientSchema = z.object({ id: z.string().min(1), title: z.string().min(1), status: clientStatusSchema,
  sites: z.array(z.string()).default([]), monthlyBudget: z.number().nonnegative().optional(),
  targetCpa: z.number().nonnegative().optional(), contacts: z.array(clientContactSchema).default([]),
  agreements: z.string().default(""), links: clientLinksSchema.default({ other: [] }),
  notes: z.string().default(""), profile: siteProfileSchema.optional(),
  direct: directBindingSchema.optional(), metrika: metrikaBindingSchema.optional(),
  createdAt: z.string(), updatedAt: z.string() });
changeOriginSchema = z.object({ source: z.enum(["ui", "rpc", "cli", "agent", "system"]),
  actor: z.string().min(1) });

// src/modules/worklog/models/work-log.ts
workCategorySchema = z.enum(["optimization", "analytics", "creative", "communication",
  "reporting", "setup", "other"]);
workLogInputSchema = z.object({ clientId: z.string(), at: z.string().datetime({ offset: true }).optional(),
  category: workCategorySchema, title: z.string().min(1).max(300), comment: z.string().max(10_000).optional(),
  durationMin: z.number().int().min(0).max(1440).optional(),
  campaignIds: z.array(z.number().int()).default([]), changeIds: z.array(z.number().int()).default([]) });

// src/modules/hypotheses/models/hypothesis.ts
hypothesisStatusSchema = z.enum(["testing", "worked", "failed", "cancelled"]);
windowSchema = z.object({ from: isoDay, to: isoDay }).refine(w => w.from <= w.to, "badPeriod");
metricsSchema = z.object({ cost: z.number().nullable(), clicks: z.number().nullable(),
  impressions: z.number().nullable(), conversions: z.number().nullable(), cpa: z.number().nullable(),
  ctr: z.number().nullable(), visits: z.number().nullable().optional(),
  bounceRate: z.number().nullable().optional(), metrikaConversions: z.number().nullable().optional(),
  source: z.enum(["auto", "manual", "mixed"]), manualFields: z.array(z.string()).default([]),
  capturedAt: z.string().optional(), errors: z.array(z.string()).default([]) });
hypothesisSchema = z.object({ id, clientId, title: z.string().min(1), idea: z.string().default(""),
  changeSummary: z.string().default(""), campaignIds: z.array(z.number().int()).default([]),
  workLogIds: z.array(z.number().int()).default([]), changeIds: z.array(z.number().int()).default([]),
  before: windowSchema.optional(), after: windowSchema.optional(), status: hypothesisStatusSchema,
  conclusion: z.string().default(""), metricsBefore: metricsSchema.optional(),
  metricsAfter: metricsSchema.optional(), createdAt, updatedAt, closedAt: z.string().optional() });
```

### Client brief (agent contract, `schemaVersion: 1`)

```ts
{ schemaVersion: 1, generatedAt: string,
  client: { id, title, status, sites, monthlyBudget?, targetCpa?, contacts, agreements, links, notes },
  passport: { source: "project" | "client" | "none", projectId?: string, profile: SiteProfile | null,
              completeness: { filled, total, missing } | null },
  connections: { direct: { accountId, login, source: "yandex" | "ohmyseo", isAgency, clientLogin?, campaignFilter? } | null,
                 metrika: { accountId, login, counterId, counterName?, goals: Array<{ id, name }> , error?: string } | null },
  automations: Array<{ projectId, title, enabled, jobs: Array<{ id, title, enabled, lastStatus?: string, lastDay?: string }> }>,
  recentWork: { from, to, summary: ChangelogSummary, entries: ChangelogEntry[] /* newest first, max 50 */ },
  hypotheses: { active: Hypothesis[], closed: Hypothesis[] /* last 10 by closedAt */ } }
```

No token, refresh token or secret ever appears in the brief (built from `publicAccount`).

## Tasks

### Phase 1 — Foundation and the `clients` module

- [ ] Task 1: Shared Moscow day-range helpers and TypeScript include for `src/`. Files: `src/shared/moscow-range.ts`, `src/shared/iso-day.ts`, `tsconfig.json`, `tests/moscow-range.test.ts`. Depends on none.
  - Проверка: `npx vitest run tests/moscow-range.test.ts`
  - Ожидаемый результат: tests cover a normal range, `from === to`, `from > to` → `badPeriod`, malformed day, the UTC boundary (`2026-12-07` → `2026-12-06T21:00:00.000Z`), and `defaultRange` with an injected `now` near Moscow midnight.
- [ ] Task 2: Client models, append-only migrations and repositories. Files: `src/modules/clients/models/client.ts`, `src/modules/clients/models/audit.ts`, `src/modules/clients/repositories/migrations.ts`, `src/modules/clients/repositories/clients-repo.ts`, `src/modules/clients/repositories/audit-repo.ts`, `src/modules/clients/index.ts`, `db.ts`, `tests/clients-repo.test.ts`. Depends on 1.
  - Проверка: `npx vitest run tests/clients-repo.test.ts`
  - Ожидаемый результат: in-memory DB with `applyMigrations` (full `MIGRATIONS`) round-trips a client with every dossier field, link/move of a project, audit list ordering and range filter; applying migrations twice is a no-op; existing `tests/db.test.ts` still passes (`npx vitest run tests/db.test.ts`).
- [ ] Task 3: Client service and idempotent KV-project → client migration. Files: `src/modules/clients/services/client-service.ts`, `src/modules/clients/services/migrate-projects.ts`, `src/modules/clients/services/audit-diff.ts`, `src/modules/clients/index.ts`, `tests/clients-service.test.ts`, `tests/clients-migration.test.ts`. Depends on 2.
  - Проверка: `npx vitest run tests/clients-migration.test.ts`
  - Ожидаемый результат: covers C1 and C2 — real fixtures from `tests/fixtures/projects.ts` plus a `pipelineSchema.parse(...)` project with agency `clientLogin`; second run is a no-op; KV projects array is deep-equal before/after; a pre-existing client with the same id gets linked, not duplicated.
- [ ] Task 4: Clients RPC contract, handlers and `server.ts` wiring (start-up migration, audit hooks on existing project/passport RPCs). Files: `src/modules/clients/contract.ts`, `src/modules/clients/handlers/rpc.ts`, `src/modules/clients/index.ts`, `server.ts`, `tests/server-clients.test.ts`, `tests/server.test.ts`. Depends on 3.
  - Проверка: `npx vitest run tests/server-clients.test.ts`
  - Ожидаемый результат: plugin start migrates a seeded KV project into a client; `clients.save` creates a client without projects; `projects.save` with `clientId` links; `passportSet` writes passport audit rows; existing RPC names are still registered.

### Phase 2 — Unified changelog and hypotheses

- [ ] Task 5: Extend Direct change-history filters (`clientLogin`, `until`, `campaignIds`) and add the account/login index. Files: `history.ts`, `db.ts`, `server.ts`, `tests/history.test.ts`. Depends on 4.
  - Проверка: `npx vitest run tests/history.test.ts`
  - Ожидаемый результат: new cases for C5/C6 (agency login equality vs `IS NULL`), `until` upper bound, `campaignIds` filter, empty `campaignIds` returns nothing, `targets` OR-group, pagination with `before` still works.
- [ ] Task 6: `worklog` module (work entries CRUD) and the 3-stream changelog service with period summary. Files: `src/modules/worklog/models/work-log.ts`, `src/modules/worklog/models/changelog.ts`, `src/modules/worklog/repositories/migrations.ts`, `src/modules/worklog/repositories/work-log-repo.ts`, `src/modules/worklog/services/work-log-service.ts`, `src/modules/worklog/services/changelog-service.ts`, `src/modules/worklog/contract.ts`, `src/modules/worklog/handlers/rpc.ts`, `src/modules/worklog/index.ts`, `db.ts`, `server.ts`, `tests/worklog.test.ts`, `tests/changelog.test.ts`. Depends on 5.
  - Проверка: `npx vitest run tests/worklog.test.ts`
  - Ожидаемый результат: add/update/remove with audit rows, `durationMin` optional and bounded 0–1440, soft-deleted rows hidden.
- [ ] Task 7: `hypotheses` module with windows, statuses, Direct auto snapshot and manual metrics. Files: `src/modules/hypotheses/models/hypothesis.ts`, `src/modules/hypotheses/models/metrics.ts`, `src/modules/hypotheses/repositories/migrations.ts`, `src/modules/hypotheses/repositories/hypotheses-repo.ts`, `src/modules/hypotheses/services/hypothesis-service.ts`, `src/modules/hypotheses/services/snapshot-service.ts`, `src/modules/hypotheses/contract.ts`, `src/modules/hypotheses/handlers/rpc.ts`, `src/modules/hypotheses/index.ts`, `db.ts`, `server.ts`, `tests/hypotheses.test.ts`. Depends on 6.
  - Проверка: `npx vitest run tests/hypotheses.test.ts`
  - Ожидаемый результат: lifecycle testing → worked/failed/cancelled; invalid window → `badPeriod`; C8 snapshot sums only listed campaigns using a fake `directMetrics`; manual override survives re-snapshot; missing binding gives `directBindingMissing`; no Direct write method is ever called on the fake client.

### Phase 3 — Yandex Metrika (read-only)

- [ ] Task 8: `metrika` module: read-only API client, typed errors, cached counters/goals, counter summary RPC. Files: `src/modules/metrika/models/metrika.ts`, `src/modules/metrika/services/metrika-client.ts`, `src/modules/metrika/services/metrika-service.ts`, `src/modules/metrika/repositories/metrika-cache.ts`, `src/modules/metrika/contract.ts`, `src/modules/metrika/handlers/rpc.ts`, `src/modules/metrika/index.ts`, `server.ts`, `tests/metrika-client.test.ts`, `tests/metrika-service.test.ts`. Depends on 7.
  - Проверка: `npx vitest run tests/metrika-client.test.ts`
  - Ожидаемый результат: fake `fetch` responses for counters, goals, summary (with goal chunking); 403 → `scope` (C7); token never appears in thrown messages; only `GET`.
- [ ] Task 9: Metrika goal names in analytics and the Metrika part of hypothesis snapshots. Files: `server.ts`, `components/analytics.tsx`, `src/modules/hypotheses/services/snapshot-service.ts`, `tests/analytics-goal-names.test.ts`, `tests/hypotheses.test.ts`. Depends on 8.
  - Проверка: `npx vitest run tests/analytics-goal-names.test.ts`
  - Ожидаемый результат: analytics RPC with `clientId` returns names (C5); Metrika 403 yields `goalNamesError: "metrikaScope"` while totals are intact; without `clientId` the output is identical to the current shape.

### Phase 4 — Read models for the portfolio and the agent surface

- [ ] Task 10: Portfolio, per-client 7-day summary, client-aware overview and the structured client brief (RPC). Files: `src/modules/clients/services/portfolio-service.ts`, `src/modules/clients/services/brief-service.ts`, `src/modules/clients/models/brief.ts`, `src/modules/clients/contract.ts`, `src/modules/clients/handlers/rpc.ts`, `src/modules/clients/index.ts`, `server.ts`, `tests/client-brief.test.ts`, `tests/clients-portfolio.test.ts`. Depends on 9.
  - Проверка: `npx vitest run tests/client-brief.test.ts`
  - Ожидаемый результат: brief for C1 uses the project passport, for C3 has `connections.direct = null` and `passport.source = "none"`; JSON never contains `accessToken`/`refreshToken` values; `schemaVersion === 1`.
- [ ] Task 11: CLI `bb direct-queries client …` (list, brief, work, hypothesis) plus clients in `import`/`export`. Files: `src/modules/clients/handlers/cli.ts`, `server.ts`, `skills/direct-panel/SKILL.md`, `tests/client-cli.test.ts`, `tests/server.test.ts`, `tests/import.test.ts`. Depends on 10.
  - Проверка: `npx vitest run tests/client-cli.test.ts`
  - Ожидаемый результат: every subcommand happy path and usage error; `--agent` origin stored; `brief --json` parses with the brief schema.

### Phase 5 — Full-width UI on BB components

- [ ] Task 12: Add BB registry primitives and full-width layout tokens. Files: `components/ui/card.tsx`, `components/ui/tabs.tsx`, `components/ui/badge.tsx`, `components/ui/dialog.tsx`, `components/ui/sheet.tsx`, `components/ui/textarea.tsx`, `components/ui/select.tsx`, `components/ui/separator.tsx` (plus any `@bb/*` registry dependencies the CLI writes into `components/ui/` or `lib/`), `package.json`, `package-lock.json`, `app.css`. Depends on none.
  - Проверка: `npm run typecheck`
  - Ожидаемый результат: both succeed; `npm test` stays green (`npx vitest run tests/app.test.tsx`).
- [ ] Task 13: i18n keys for the whole cabinet (en/ru parity). Files: `i18n.ts`, `tests/i18n.test.ts`. Depends on none.
  - Проверка: `npx vitest run tests/i18n.test.ts`
  - Ожидаемый результат: identical key sets; new keys non-empty in both locales. Later UI tasks may append keys; each such task re-runs this test.
- [ ] Task 14: App shell with 4 top-level screens, «Клиенты» portfolio screen and «Пульс автоматики» screen. Files: `app.tsx`, `src/modules/clients/ui/clients-screen.tsx`, `src/modules/clients/ui/client-create-dialog.tsx`, `src/modules/automation/ui/pulse-screen.tsx`, `src/modules/automation/ui/run-panel.tsx`, `src/modules/automation/index.ts`, `i18n.ts`, `tests/app.test.tsx`, `tests/clients-ui.test.tsx`. Depends on 11, 12, 13.
  - Проверка: `npx vitest run tests/clients-ui.test.tsx`
  - Ожидаемый результат: exactly 4 top-level screen buttons rendered; all three test files green.
- [ ] Task 15: «Подключения» screen (accounts map + account-level Direct history) and «Настройки» screen with `ohmyseoAuth`. Files: `src/modules/clients/ui/connections-screen.tsx`, `src/modules/settings/ui/settings-screen.tsx`, `src/modules/settings/index.ts`, `components/keys.tsx`, `app.tsx`, `i18n.ts`, `tests/accounts-ui.test.tsx`, `tests/app.test.tsx`, `tests/connections-ui.test.tsx`. Depends on 14.
  - Проверка: `npx vitest run tests/connections-ui.test.tsx`
  - Ожидаемый результат: each account row lists the clients bound to it as Direct (with `clientLogin`) and as Metrika (counter name); OhMySEO accounts show the «только Директ» badge; the history panel keeps manual `historySync`.
- [ ] Task 16: Client card shell with 5 tabs and the «Обзор и поднаготная» tab. Files: `src/modules/clients/ui/client-card.tsx`, `src/modules/clients/ui/overview-tab.tsx`, `src/modules/clients/ui/dossier-form.tsx`, `app.tsx`, `i18n.ts`, `tests/client-card-ui.test.tsx`. Depends on 15.
  - Проверка: `npx vitest run tests/client-card-ui.test.tsx`
  - Ожидаемый результат: 5 tab triggers with the Russian labels; editing budget/status/contacts/links calls `clients.save` with the right payload; client without projects edits `client.profile`.
- [ ] Task 17: «Чейнджлог и работы» and «Гипотезы и результаты» tabs. Files: `src/modules/worklog/ui/changelog-tab.tsx`, `src/modules/worklog/ui/work-entry-dialog.tsx`, `src/modules/hypotheses/ui/hypotheses-tab.tsx`, `src/modules/hypotheses/ui/hypothesis-dialog.tsx`, `src/modules/hypotheses/ui/metrics-table.tsx`, `src/modules/clients/ui/client-card.tsx`, `i18n.ts`, `tests/changelog-ui.test.tsx`, `tests/hypotheses-ui.test.tsx`. Depends on 16.
  - Проверка: `npx vitest run tests/changelog-ui.test.tsx`
  - Ожидаемый результат: range change refetches `changelog.list` with `from`/`to`; summary renders totals; add-work dialog sends `durationMin` only when filled.
- [ ] Task 18: «Аналитика и подключения» and «Автоматизации» tabs. Files: `src/modules/clients/ui/analytics-connections-tab.tsx`, `src/modules/clients/ui/bindings-editor.tsx`, `src/modules/metrika/ui/metrika-card.tsx`, `src/modules/automation/ui/automations-tab.tsx`, `src/modules/automation/index.ts`, `src/modules/clients/ui/client-card.tsx`, `components/analytics.tsx`, `app.tsx`, `i18n.ts`, `tests/client-card-ui.test.tsx`, `tests/automations-ui.test.tsx`, `tests/app.test.tsx`. Depends on 17.
  - Проверка: `npx vitest run tests/client-card-ui.test.tsx`
  - Ожидаемый результат: the bindings editor saves Direct and Metrika bindings through `clients.save`; an OhMySEO account cannot be selected for Metrika (C4); `metrikaScope` shows `metrikaScopeHint`; the Metrika card shows visits, bounce rate and conversions.

### Phase 6 — Agent workflow, docs and release readiness

- [ ] Task 19: Rewrite `skills/direct-panel/SKILL.md` for the client workflow and point `project-passport` to clients. Files: `skills/direct-panel/SKILL.md`, `skills/project-passport/SKILL.md`, `tests/panel.test.ts`. Depends on 11, 18.
  - Проверка: `npx vitest run tests/panel.test.ts`
  - Ожидаемый результат: «documents every CLI subcommand» passes with the new `client` subcommand.
- [ ] Task 20: Version 0.5.0 and the full offline verification pass. Files: `package.json`, `package-lock.json`, `tests/panel.test.ts`. Depends on 19.
  - Проверка: `npm run typecheck`
  - Ожидаемый результат: all three succeed with no skipped new specs.
- [ ] Task 21: Documentation checkpoint (`/aif-docs`). Files: `README.md`, `PROJECT.md`, `AGENTS.md`, `docs/index.md`, `docs/architecture.md`, `docs/api.md`, `docs/data-model.md`, `docs/gotchas.md`, `docs/decisions.md`, `docs/features/clients-cabinet.md`, `docs/features/change-history.md`, `docs/features/analytics-and-sheets.md`, `.ai-factory/DESCRIPTION.md`, `.ai-factory/ARCHITECTURE.md`. Depends on 20.
  - Проверка: `npx vitest run tests/panel.test.ts`
  - Ожидаемый результат: docs build nothing, but links resolve (manual check of relative links in the changed files) and the panel test stays green.

---

## Task details

### Task 1: Shared Moscow day-range helpers and TypeScript include for `src/`

**Deliverable**
- `src/shared/iso-day.ts`: `isoDaySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)` plus `isIsoDay(value)`.
- `src/shared/moscow-range.ts` (pure, no `node:*`):
  - `moscowDayStartIso(day: string): string` → UTC ISO of `day 00:00 Europe/Moscow` (Moscow is fixed UTC+3; implement as `new Date(`${day}T00:00:00+03:00`).toISOString()` and document the assumption next to `slots.ts`).
  - `moscowRangeToIso({ from, to }): { sinceIso, untilIso }` → `[from 00:00 MSK, (to + 1 day) 00:00 MSK)`; throws `Error("badPeriod")` when `from > to` or a day is malformed. Reuse `addDays` from `slots.ts`.
  - `defaultRange(now: number, days: number): { from, to }` → last `days` Moscow days ending today (`moscowParts(now).date`).
- `tsconfig.json`: add `"src"` to `include` so `npm run typecheck` covers new modules.

**Logging:** pure helpers; no logging. Errors are plain `Error("badPeriod")` codes for handlers to map.

**Verification**
Проверка: `npx vitest run tests/moscow-range.test.ts`
Ожидаемый результат: tests cover a normal range, `from === to`, `from > to` → `badPeriod`, malformed day, the UTC boundary (`2026-12-07` → `2026-12-06T21:00:00.000Z`), and `defaultRange` with an injected `now` near Moscow midnight.

### Task 2: Client models, append-only migrations and repositories

**Deliverable**
- `models/client.ts`: the schemas from «Target data model» (`clientStatusSchema`, `clientContactSchema`, `clientLinksSchema`, `directBindingSchema`, `metrikaBindingSchema`, `clientSchema`, `clientInputSchema` = `clientSchema` without `createdAt`/`updatedAt`, `id` optional for create) and `type Client`.
- `models/audit.ts`: `auditEntitySchema = z.enum(["client", "passport", "project", "pipeline", "binding", "hypothesis", "worklog"])`, `changeOriginSchema`, `type AuditEntry`.
- `repositories/migrations.ts`: `export const CLIENTS_MIGRATIONS: string[]` with the 4 statements of the clients block.
- `db.ts`: append `...CLIENTS_MIGRATIONS` to the end of `MIGRATIONS` with a comment «append-only: new statements go to the end». `db.ts` imports the module's migrations through `src/modules/clients/index.ts`.
- `repositories/clients-repo.ts`: `listClients(db)`, `getClient(db, id)`, `upsertClient(db, client)`, `listProjectLinks(db)`, `projectIdsOf(db, clientId)`, `clientIdOfProject(db, projectId)`, `linkProject(db, { projectId, clientId, at })` (upsert = move). Row mapping: `id/title/status/created_at/updated_at` columns + `data` JSON parsed with `clientSchema` (invalid JSON rows are skipped and reported through the return value `{ clients, invalid: string[] }` of `listClients`, never thrown).
- `repositories/audit-repo.ts`: `recordAudit(db, entries)` (transaction), `listAudit(db, { clientId, sinceIso?, untilIso?, limit? })` ordered `at DESC, id DESC`.
- `index.ts`: public surface (schemas, types, migrations, repo functions needed by other modules).

**Logging:** `listClients` returns `invalid` ids so the service can write an audit row `field: "invalidRow"`; no console.

**Verification**
Проверка: `npx vitest run tests/clients-repo.test.ts`
Ожидаемый результат: in-memory DB with `applyMigrations` (full `MIGRATIONS`) round-trips a client with every dossier field, link/move of a project, audit list ordering and range filter; applying migrations twice is a no-op; existing `tests/db.test.ts` still passes (`npx vitest run tests/db.test.ts`).

### Task 3: Client service and idempotent KV-project → client migration

**Deliverable**
- `services/audit-diff.ts`: `diffFields(before, after, prefix)` → `{ field, before, after }[]` for top-level dossier fields and nested `links`, `direct`, `metrika`; arrays compared by JSON.
- `services/client-service.ts` — `createClientService(deps: { db; now: () => number; newId: () => string })`:
  - `list()`, `get(id)` (throws `clientMissing`), `create(input, origin)` (id = provided or `slugify(title)` + `-` + 4 chars of `newId()`; `status` default `onboarding`), `update(id, patch, origin)` (writes audit rows from `diffFields`, `entity: "client"` or `"binding"` for `direct`/`metrika`), `setStatus(id, status, origin)`, `moveProject({ projectId, clientId }, origin)` (audit on both clients, `entity: "project"`), `projectsOf(clientId)`.
  - No delete; `archived` status hides a client from the default portfolio filter.
- `services/migrate-projects.ts` — `migrateProjects(deps: { db; now; projects: Project[]; accounts: AccountRow[] }): { created: string[]; linked: string[] }`:
  - For each KV project without a `client_projects` row: if a client with `id === project.id` exists, link to it; else create a client with `id = project.id`, `title = project.title`, `status = project.enabled ? "active" : "paused"`, `sites = [project.site]` (non-empty only), `links.site = project.site`, `links.sheet = pipeline.sheetId ?? project.sheetId` as a full URL when it is an id, `notes = project.notes ?? ""`, `profile` **not** copied for pipeline projects (the passport stays in `pipeline.profile`, which is the judge's source), `direct = { accountId, clientLogin, campaignFilter }` from `pipeline`, else from legacy `project.direct` (resolve `direct.account` against `accounts` by id or login; skip binding when unresolved), and link the project.
  - Pure with respect to KV: it never rewrites `projects`, so schedules, ledger and passports stay byte-identical.
  - Idempotent: a second call returns empty `created`/`linked`.
- `index.ts`: export the service factory and `migrateProjects`.

**Logging:** one `client_audit` row per created client (`source: "system"`, `actor: "migrate-projects"`, `field: "created"`, `note: "from project <id>"`) and per link (`entity: "project"`, `field: "linked"`).

**Verification**
Проверка: `npx vitest run tests/clients-migration.test.ts`
Ожидаемый результат: covers C1 and C2 — real fixtures from `tests/fixtures/projects.ts` plus a `pipelineSchema.parse(...)` project with agency `clientLogin`; second run is a no-op; KV projects array is deep-equal before/after; a pre-existing client with the same id gets linked, not duplicated.
Проверка: `npx vitest run tests/clients-service.test.ts`
Ожидаемый результат: create without projects (C3), update writes field-level audit rows, binding change uses `entity: "binding"`, move project audits both clients, `clientMissing` on unknown id.

### Task 4: Clients RPC contract, handlers and `server.ts` wiring

**Deliverable**
- `contract.ts` exports `clientsRpc = defineRpcContract({...})`:
  - `"clients.list"`: input `z.object({ includeArchived: z.boolean().optional() }).nullable()` → `{ clients: Client[]; links: Array<{ projectId; clientId }> }`.
  - `"clients.get"`: `{ clientId }` → `{ client, projectIds }`.
  - `"clients.save"`: `{ client: clientInputSchema, origin?: changeOriginSchema }` → `Client` (create when `id` absent/unknown, otherwise update).
  - `"clients.moveProject"`: `{ projectId, clientId, origin? }` → `boolean`.
  - `"clients.audit"`: `{ clientId, from?, to?, limit? }` → `AuditEntry[]`.
- `handlers/rpc.ts`: `createClientsHandlers(deps: { service; serial; ensureClients; publish })` — every handler awaits `ensureClients()` and runs inside `serial(...)`; mutating handlers call `publish("changed", { clients: true })`.
- `server.ts`:
  - `rpcContract = defineRpcContract({ ...existing, ...clientsRpc })` so the UI keeps a single typed contract; register the clients handlers with a separate `bb.rpc.register(clientsRpc, handlers)` (keeps the existing main registration and its 18 methods intact).
  - `ensureClients = () => migrateProjects({ db, now, projects: await projects(), accounts: listAccounts(db) })`; call it once at start-up through `void serial(ensureClients)` after `serial` is defined, inside `projects.list`, after `importConfig`, and after `projects.save`.
  - `projects.save` input becomes `z.object({ project: projectSchema, clientId: z.string().optional() })`; when `clientId` is given the project is linked/moved to it; otherwise `ensureClients` creates a client for a new project.
  - Audit hooks (`source: "rpc"` unless an `origin` is passed): `projects.save` (`entity: "pipeline"`, one row per changed top-level pipeline key, values summarized as JSON), `projects.setEnabled` (`entity: "project"`, `field: "enabled"` or `jobs.<id>.enabled`), `passportSet` (`entity: "passport"`, field-level diff of `siteProfile`). Hooks resolve the client through `clientIdOfProject`.
- Tests: new `tests/server-clients.test.ts` reusing the `fakeBb()` pattern from `tests/server.test.ts` (copy the helper into `tests/helpers/fake-bb.ts` only if both files need it; then update `tests/server.test.ts` to import it).

**Logging:** audit rows as listed; handler errors surface as `Error(code)` with `maskText` applied to any upstream message.

**Verification**
Проверка: `npx vitest run tests/server-clients.test.ts`
Ожидаемый результат: plugin start migrates a seeded KV project into a client; `clients.save` creates a client without projects; `projects.save` with `clientId` links; `passportSet` writes passport audit rows; existing RPC names are still registered.
Проверка: `npx vitest run tests/server.test.ts`
Ожидаемый результат: all pre-existing server tests stay green (main registration still has 18 methods; CLI count unchanged in this task).

### Task 5: Extend Direct change-history filters

**Deliverable**
- `history.ts` `ChangeFilter` gains `clientLogin?: string | null` (`null` → `client_login IS NULL`, string → equality, `undefined` → no filter), `until?: string` (`at < ?`), `campaignIds?: number[]` (`campaign_id IN (...)`, empty array → no rows, never «all»), and `targets?: Array<{ accountId: string; clientLogin: string | null }>` (OR-group of account/login pairs used by the changelog).
- `db.ts`: append `CREATE INDEX IF NOT EXISTS change_history_account_login_at ON change_history (account_id, client_login, at)` after the clients block.
- `server.ts`: RPC `history` input adds optional `clientLogin: z.string().nullable().optional()`, `until: z.string().optional()`, `campaignIds: z.array(z.number().int()).max(500).optional()`. CLI `history` is unchanged (optional `--client-login L` and `--until D` flags are added without changing existing output).

**Logging:** none beyond existing; invalid filters throw `Error("badFilter")`.

**Verification**
Проверка: `npx vitest run tests/history.test.ts`
Ожидаемый результат: new cases for C5/C6 (agency login equality vs `IS NULL`), `until` upper bound, `campaignIds` filter, empty `campaignIds` returns nothing, `targets` OR-group, pagination with `before` still works.

### Task 6: `worklog` module and the 3-stream changelog service

**Deliverable**
- `models/work-log.ts`: `workCategorySchema`, `workLogInputSchema`, `workLogSchema` (adds `id`, `source`, `actor`, `createdAt`, `updatedAt`).
- `models/changelog.ts`: `changelogStreamSchema = z.enum(["direct", "panel", "work"])`; `ChangelogEntry` discriminated union `{ stream: "direct", change: ChangeListEntry } | { stream: "panel", audit: AuditEntry } | { stream: "work", work: WorkLog }` with shared `at`; `ChangelogSummary = { from, to, counts: Record<stream, number>, workByCategory: Record<category, { count, minutes }>, totalMinutes, workDays: number, directByObjectType: Record<string, number> }`.
- `repositories/migrations.ts` (`WORKLOG_MIGRATIONS`, appended to `db.ts` after the history index) and `repositories/work-log-repo.ts` (insert, update, soft delete via `deleted_at`, list by client and ISO range excluding deleted).
- `services/work-log-service.ts`: `add(input, origin)` (default `at = new Date(now()).toISOString()`), `update(id, patch, origin)`, `remove(id, origin)`; each writes a `client_audit` row (`entity: "worklog"`) through the clients module API.
- `services/changelog-service.ts`: `listChangelog({ clientId, from, to, streams?, limit? })`:
  - Range through `moscowRangeToIso`; default range = last 30 Moscow days.
  - Direct targets = client `direct` binding + `pipeline.accountId/clientLogin` of every linked project (deduplicated; `clientLogin` absent → `null`); when the client has `direct.campaignFilter.ids`, filter Direct rows by those ids.
  - Merge 3 streams, sort `at DESC`, cut to `limit` (default 500, max 2000); summary is computed over the full range, not only over the cut page.
  - Depends on history through a port `listChanges` injected by `server.ts` (no direct table reads from another module).
- `contract.ts`: `"worklog.add"`, `"worklog.update"`, `"worklog.remove"`, `"changelog.list"` (`{ clientId, from?, to?, streams?, limit? }` → `{ entries, summary, truncated: boolean }`).
- `handlers/rpc.ts` + `server.ts` wiring (spread into `rpcContract`, register with `serial`, publish `changed` `{ worklog: true }`).

**Logging:** audit rows for every work-entry mutation; changelog errors (`badPeriod`, `clientMissing`) as error codes.

**Verification**
Проверка: `npx vitest run tests/worklog.test.ts`
Ожидаемый результат: add/update/remove with audit rows, `durationMin` optional and bounded 0–1440, soft-deleted rows hidden.
Проверка: `npx vitest run tests/changelog.test.ts`
Ожидаемый результат: 3 streams merged in time order; Moscow boundaries (an entry at `20:59Z` the day before belongs to the previous Moscow day, `21:00Z` to the next); C5 login filter; client without Direct binding gets only panel/work streams (C3); summary totals minutes and work days over the full range while `truncated` is reported.

### Task 7: `hypotheses` module

**Deliverable**
- `models/hypothesis.ts`, `models/metrics.ts`: schemas from «Target data model»; `applyManual(auto, manual)` merges manual fields into an auto snapshot and sets `source` (`auto` | `manual` | `mixed`) and `manualFields`; `deltaOf(before, after)` → absolute and relative change per metric (`null` when a side is `null` or zero base).
- Migrations (`HYPOTHESES_MIGRATIONS`, appended after the worklog block) and repository.
- `services/hypothesis-service.ts`: `create`, `update`, `close({ id, status: worked|failed|cancelled, conclusion })` (sets `closedAt`; `testing` cannot be a close status), `reopen`, `list({ clientId, status? })`, `get`; every mutation writes `client_audit` (`entity: "hypothesis"`).
- `services/snapshot-service.ts`: `snapshot({ hypothesisId, side: "before" | "after" | "both" })` over a port `directMetrics({ binding, from, to, campaignIds }) → Totals` built in `server.ts` from `directFor(binding.accountId, binding.clientLogin)` + `performanceReport` + `summarize` (`analytics.ts`), filtered by `campaignIds` (hypothesis ids, else client `campaignFilter.ids`, else all campaigns of the binding). Without a Direct binding the snapshot stores `errors: ["directBindingMissing"]`. Re-snapshot keeps fields listed in `manualFields`.
- `setMetrics({ hypothesisId, side, metrics })` for manual edit or fully manual fill.
- Contract: `"hypotheses.list"`, `"hypotheses.get"`, `"hypotheses.save"`, `"hypotheses.close"`, `"hypotheses.snapshot"`, `"hypotheses.setMetrics"`; registered in `server.ts` through `serial`.

**Logging:** audit rows for create/update/close/snapshot/setMetrics (`field: "metricsBefore"` etc.); masked upstream errors stored in `metrics.errors`.

**Verification**
Проверка: `npx vitest run tests/hypotheses.test.ts`
Ожидаемый результат: lifecycle testing → worked/failed/cancelled; invalid window → `badPeriod`; C8 snapshot sums only listed campaigns using a fake `directMetrics`; manual override survives re-snapshot; missing binding gives `directBindingMissing`; no Direct write method is ever called on the fake client.

### Task 8: `metrika` module (read-only)

**Deliverable**
- `services/metrika-client.ts` — `createMetrikaClient({ token, fetch })`, header `Authorization: OAuth <token>`, base `https://api-metrika.yandex.net`:
  - `counters()` → `GET /management/v1/counters` → `Array<{ id, name, site }>`.
  - `goals(counterId)` → `GET /management/v1/counter/{id}/goals` → `Array<{ id, name, type }>`.
  - `summary({ counterId, from, to, goalIds })` → `GET /stat/v1/data?ids=&date1=&date2=&metrics=ym:s:visits,ym:s:bounceRate[,ym:s:goal<id>reaches…]&accuracy=full` → `{ visits, bounceRate, goalReaches: Record<goalId, number>, conversions }`; at most 20 metrics per request (chunk goals).
  - Only `GET` requests exist in the client; a unit test asserts every call uses `GET`.
  - `MetrikaApiError` with `kind: "scope" | "auth" | "notFound" | "quota" | "http"`; 403 → `scope`, 401 → `auth`, 404 → `notFound`, 429 → `quota`; messages pass through `maskText`.
- `repositories/metrika-cache.ts`: counters/goals cached in `cache` (`ns: "metrika"`, key `[accountId, kind, counterId]`, TTL 6 h); summaries cached 30 min.
- `services/metrika-service.ts`: resolves the account (`getAccount` + `ensureFresh` + `upsertAccount` via injected ports), rejects `source: "ohmyseo"` with `metrikaUnsupportedSource` (C4), maps `MetrikaApiError` to codes `metrikaScope`, `metrikaAuth`, `metrikaNotFound`, `metrikaQuota`, `metrikaHttp`; `goalNames(accountId, counterId) → Record<number, string>`.
- Contract: `"metrika.counters"` (`{ accountId }`), `"metrika.goals"` (`{ accountId, counterId }`), `"metrika.summary"` (`{ clientId, from, to }` → summary or `{ error }`). Binding itself is saved through `clients.save` (`client.metrika`).
- `server.ts`: wiring; no new secrets (uses the account OAuth token); `/oauth/start` stays without `scope`.

**Logging:** typed error codes and masked messages; cache hits are not logged.

**Verification**
Проверка: `npx vitest run tests/metrika-client.test.ts`
Ожидаемый результат: fake `fetch` responses for counters, goals, summary (with goal chunking); 403 → `scope` (C7); token never appears in thrown messages; only `GET`.
Проверка: `npx vitest run tests/metrika-service.test.ts`
Ожидаемый результат: C4 rejection; C6 same-account usage; cache hit avoids a second fetch; expired token is refreshed through the injected `ensureFresh` port.

### Task 9: Metrika goal names in analytics and in snapshots

**Deliverable**
- `server.ts`: RPC `analytics` input adds optional `clientId`; when the client has a `metrika` binding the output gets `goalNames: Record<number, string>` (errors → `goalNamesError` code, analytics still returned). CLI `stats` adds optional `--client <id>` with the same behaviour; plain output prints `name (id)` when known.
- `components/analytics.tsx`: accept optional `clientId` and render `goalNames[goalId] ?? goalId` in the goals table (minimal change; full client-card integration happens in Task 18).
- `snapshot-service.ts`: add the Metrika port (`visits`, `bounceRate`, `metrikaConversions` = sum of bound `goalIds` reaches) when the client has a Metrika binding; a Metrika failure adds a masked code to `errors` and keeps Direct numbers.

**Logging:** error codes in output; no console.

**Verification**
Проверка: `npx vitest run tests/analytics-goal-names.test.ts`
Ожидаемый результат: analytics RPC with `clientId` returns names (C5); Metrika 403 yields `goalNamesError: "metrikaScope"` while totals are intact; without `clientId` the output is identical to the current shape.
Проверка: `npx vitest run tests/hypotheses.test.ts`
Ожидаемый результат: snapshot includes Metrika fields when bound and records a masked error when the Metrika port fails.

### Task 10: Portfolio, summaries, client-aware overview and brief

**Deliverable**
- `services/portfolio-service.ts`: `portfolio({ includeArchived })` → rows `{ clientId, title, status, direct: { accountId, login, source, clientLogin } | null, metrika: { accountId, counterId } | null, automation: { projects, enabledProjects, health: "ok" | "warn" | "fail" | "none" }, activeHypotheses, lastWorkAt?: string }`. Health is derived from `runner.overview(7)` cells of linked projects (any `red` → `fail`, any `amber` → `warn`, any `green` → `ok`, else `none`). `lastWorkAt` = max `at` over work logs, panel audit (excluding `system`) and Direct changes of the client targets.
- `clients.summary({ clientId, days })` → `{ from, to, cost, clicks, conversions, cpa } | { error }` through the existing `analyticsFor` (30-min cache), Direct binding required (`directBindingMissing` otherwise). The UI loads it lazily per row so 10+ clients do not block the screen.
- `overview` RPC output adds `clientId` and `clientTitle` per project (additive) for the pulse grouping.
- `models/brief.ts` + `services/brief-service.ts`: `brief({ clientId, days = 30 })` builds the contract from «Client brief»; passport source priority: first linked pipeline project with a profile → `client.profile` → `none`; Metrika goal names best-effort (error code in `connections.metrika.error`).
- Contract additions: `"clients.portfolio"`, `"clients.summary"`, `"clients.brief"`.

**Logging:** masked error codes inside rows; no secrets in outputs (assert in tests with a fake account that has tokens).

**Verification**
Проверка: `npx vitest run tests/client-brief.test.ts`
Ожидаемый результат: brief for C1 uses the project passport, for C3 has `connections.direct = null` and `passport.source = "none"`; JSON never contains `accessToken`/`refreshToken` values; `schemaVersion === 1`.
Проверка: `npx vitest run tests/clients-portfolio.test.ts`
Ожидаемый результат: health mapping, `activeHypotheses`, `lastWorkAt` ignores `system` audit rows, `clients.summary` without binding returns `directBindingMissing`.

### Task 11: CLI `bb direct-queries client …` and clients in import/export

**Deliverable**
- `src/modules/clients/handlers/cli.ts`: `runClientCli(argv, deps)` with subcommands (all writes inside `serial`; `--agent <name>` sets `origin = { source: "agent", actor: name }`, otherwise `{ source: "cli", actor: "cli" }`):
  - `bb direct-queries client list [--all] [--json]`
  - `bb direct-queries client brief <client> [--days N] [--json]` (plain output = readable Markdown-like text; `--json` = brief contract)
  - `bb direct-queries client work add <client> --title T --category C [--minutes N] [--comment X] [--at ISO] [--campaigns id,id] [--agent NAME]`
  - `bb direct-queries client work list <client> [--from D] [--to D] [--json]` (prints the 3-stream changelog and the summary line «N entries, M min»)
  - `bb direct-queries client hypothesis add <client> --title T [--idea X] [--change X] [--campaigns id,id] [--before D..D] [--after D..D] [--agent NAME]`
  - `bb direct-queries client hypothesis list <client> [--status S] [--json]`
  - `bb direct-queries client hypothesis snapshot <id> [--side before|after|both]`
  - `bb direct-queries client hypothesis close <id> --status worked|failed|cancelled --conclusion X`
  - `<client>` resolves by id or exact title.
- `server.ts`: register the `client` command in `bb.cli.register` (`usage` lines with the literal `bb direct-queries client`), route `case "client"` to `runClientCli`, extend the default usage string. `export` adds a `clients` array (and `links`); `importPayloadSchema` accepts optional `clients` and `links` (upsert through the service, then `ensureClients`). Old payloads without `clients` behave exactly as before.
- `skills/direct-panel/SKILL.md`: add a minimal «Clients» section listing every new `bb direct-queries client …` usage so `tests/panel.test.ts` stays green (full rewrite in Task 19).
- `tests/server.test.ts`: CLI command count 10 → 11 and `client` in the expected list.

**Logging:** CLI errors return `{ exitCode: 1, stderr: maskText(message) }`; writes produce audit rows with the CLI/agent origin.

**Verification**
Проверка: `npx vitest run tests/client-cli.test.ts`
Ожидаемый результат: every subcommand happy path and usage error; `--agent` origin stored; `brief --json` parses with the brief schema.
Проверка: `npx vitest run tests/server.test.ts`
Ожидаемый результат: 11 CLI commands; old commands (`status`, `run`, `pipeline`, `stats`, `history`, `passport`, `import`, `export`) unchanged.
Проверка: `npx vitest run tests/import.test.ts`
Ожидаемый результат: import without `clients` is unchanged; import/export round-trip keeps clients and links.
Проверка: `npx vitest run tests/panel.test.ts`

### Task 12: BB registry primitives and full-width layout

**Deliverable**
- Add primitives from the official `@bb` registry configured in `components.json` (verified available at `desktop-v0.46.1`: `card`, `tabs`, `badge`, `dialog`, `sheet`, `textarea`, `select`, `separator`):
  ```sh
  npx shadcn@latest add @bb/card @bb/tabs @bb/badge @bb/dialog @bb/sheet @bb/textarea @bb/select @bb/separator
  ```
  Accept the registry dependencies it pulls (`@bb/icon`, `@bb/overlay-trigger`, `@bb/portal-scope`, `@bb/responsive-overlay`, `@bb/motion`, `@bb/coarse-pointer-sizing`, `@bb/use-browser-dimming-modal`, `@bb/utils`) and npm deps (`@radix-ui/react-tabs`, `@radix-ui/react-select`, `@radix-ui/react-dialog`, …) into `dependencies`. Do not overwrite existing `components/ui/*.tsx` files without diff review; keep `lib/utils.ts` behaviour.
- `app.css`: `.dq-section` loses `max-width: 52rem` (full width); add `.dq-narrow { max-width: 52rem; }` for long forms, `.dq-portfolio` grid/table styles, `.dq-card-tabs`, `.dq-kpis` (responsive `repeat(auto-fit, minmax(10rem, 1fr))`), `.dq-timeline` for the changelog, all under the existing scope and `--pk-*`/`--dq-*` tokens, no third-party CSS.

**Logging:** n/a (UI primitives).

**Verification**
Проверка: `npm run typecheck`
Проверка: `npm run build`
Ожидаемый результат: both succeed; `npm test` stays green (`npx vitest run tests/app.test.tsx`).

### Task 13: i18n keys for the cabinet

**Deliverable**
- Add key groups to both `en` and `ru` in `i18n.ts` (Russian texts are the primary UX; English mirrors them):
  - Screens: `clientsScreen`, `pulseScreen`, `connectionsScreen` (reuse `settingsTab` for «Настройки»).
  - Portfolio: status labels `clientStatusActive|Onboarding|Paused|Archived`, `portfolioDirect`, `portfolioMetrika`, `portfolio7d`, `portfolioHealth`, `portfolioHypotheses`, `portfolioLastWork`, `noConnections`, `createClient`, `showArchived`.
  - Card tabs: `cardOverview`, `cardHypotheses`, `cardChangelog`, `cardAnalytics`, `cardAutomations`.
  - Dossier: `dossierStatus`, `dossierBudget`, `dossierTargetCpa`, `dossierContacts`, `dossierAgreements`, `dossierLinks`, `linkSite|Sheet|Crm|Chat|Folder`, `dossierNotes`, `dossierSites`, `passportFromProject`, `passportClientLevel`.
  - Changelog: `streamDirect`, `streamPanel`, `streamWork`, `rangeFrom`, `rangeTo`, `addWork`, `workCategory*` (7 categories), `durationMin`, `periodSummary`, `totalMinutes`, `workDays`.
  - Hypotheses: `hypothesisNew`, `hypothesisIdea`, `hypothesisChange`, `hypothesisCampaigns`, `windowBefore`, `windowAfter`, `status*` (4), `conclusion`, `snapshotBefore`, `snapshotAfter`, `metricsManual`, `metricsDelta`.
  - Metrika/connections: `metrikaCounter`, `metrikaGoals`, `metrikaVisits`, `metrikaBounce`, `metrikaConversions`, `metrikaScopeHint` («Включите право metrika:read в OAuth-приложении Яндекса и переподключите аккаунт»), `metrikaOhmyUnsupported`, `directBinding`, `metrikaBinding`, `accountHistory`.
  - Settings: `keyOhmyseo`.
- `tests/i18n.test.ts`: assert a few new keys exist in both locales (parity test already enforces identity).

**Logging:** n/a.

**Verification**
Проверка: `npx vitest run tests/i18n.test.ts`
Ожидаемый результат: identical key sets; new keys non-empty in both locales. Later UI tasks may append keys; each such task re-runs this test.

### Task 14: App shell, «Клиенты» and «Пульс автоматики»

**Deliverable**
- `app.tsx` becomes a thin shell: `type Screen = "clients" | "pulse" | "connections" | "settings"`, header with the 4 screen switcher (`Tabs` from `components/ui/tabs.tsx`), state `openClientId` that replaces the screen with a minimal card header (client title + back button); Task 16 replaces that header with the full card. Keep `definePluginApp` / `navPanel` registration unchanged (`tests/nav.test.tsx`).
- `src/modules/automation/ui/pulse-screen.tsx` + `run-panel.tsx`: extracted `Dashboard` and `RunPanel` from `app.tsx`, grouped by `clientTitle` (from the extended `overview`), same cell glyphs/classes, same rerun behaviour.
- `src/modules/clients/ui/clients-screen.tsx`: full-width portfolio table (`clients.portfolio`), status `Badge`, Direct/Metrika connection badges, lazy 7-day KPIs per row (`clients.summary`, skeleton while loading, masked error text on failure), health pill, active hypotheses, last work date (Moscow date), filter «показать архив», click → `openClientId`.
- `client-create-dialog.tsx`: `Dialog` with title, status, site; `clients.save`.
- Tests: rewrite `tests/app.test.tsx` dashboard tests against the Pulse screen (failed cell + stage error, rerun, Russian heading) and replace «empty overview opens Projects» with «empty portfolio shows Create client»; new `tests/clients-ui.test.tsx` (portfolio rendering, lazy summary, create dialog calls `clients.save`, click opens the card route).

**Logging:** UI shows masked RPC errors in `.dq-error`; no console.

**Verification**
Проверка: `npx vitest run tests/clients-ui.test.tsx`
Проверка: `npx vitest run tests/app.test.tsx`
Проверка: `npx vitest run tests/nav.test.tsx`
Ожидаемый результат: exactly 4 top-level screen buttons rendered; all three test files green.

### Task 15: «Подключения» and «Настройки»

**Deliverable**
- `src/modules/clients/ui/connections-screen.tsx`: reuses `AccountsTab` (OAuth connect, OhMySEO import, agency clients) and adds a map per account: clients bound as Direct (with `clientLogin`) and as Metrika (counter id/name from `metrika.counters`, loaded lazily); OhMySEO accounts carry a «только Директ» badge. A collapsible «История изменений аккаунтов» panel reuses `HistoryTab` (keeps manual `historySync`).
- `src/modules/settings/ui/settings-screen.tsx`: extracted `SettingsTab` (morning line, Telegram) + `KeysPanel`.
- `components/keys.tsx`: add `{ name: "ohmyseoAuth", label: "keyOhmyseo" }` to `KEY_ROWS` so its status shows and it can be saved (status comes from `secrets.status`, which already includes `ohmyseoAuth`).
- `app.tsx`: route the two screens.
- Tests: move the history-tab tests in `tests/app.test.tsx` to navigate through «Подключения»; `tests/accounts-ui.test.tsx` adds an `ohmyseoAuth` row case; new `tests/connections-ui.test.tsx` for the account → clients map.

**Logging:** masked errors in banners.

**Verification**
Проверка: `npx vitest run tests/connections-ui.test.tsx`
Ожидаемый результат: each account row lists the clients bound to it as Direct (with `clientLogin`) and as Metrika (counter name); OhMySEO accounts show the «только Директ» badge; the history panel keeps manual `historySync`.
Проверка: `npx vitest run tests/accounts-ui.test.tsx`
Ожидаемый результат: the keys panel shows an `ohmyseoAuth` row with its status from `secrets.status`, and saving it calls the existing secrets RPC without echoing the value.
Проверка: `npx vitest run tests/app.test.tsx`
Ожидаемый результат: the history-tab tests pass when reached through «Подключения»; «Настройки» renders the morning line, Telegram and keys sections.

### Task 16: Client card shell and «Обзор и поднаготная»

**Deliverable**
- `client-card.tsx`: header (title, status badge, back button), `Tabs` with exactly 5 tabs in this order: overview, hypotheses, changelog, analytics, automations; only overview is implemented in this task, the remaining 4 tab panels render the tab components added in Tasks 17–18 (wire them there).
- `overview-tab.tsx` + `dossier-form.tsx`: edit status, monthly budget, target CPA, sites list, contacts (add/remove rows), agreements and notes (`Textarea`, Markdown kept as text), links (site, sheet, CRM, chat, folder, other), save via `clients.save` with `origin: { source: "ui", actor: "panel" }`; passport block: shows completeness of the primary pipeline project (`passportGet`) with a link to edit, or edits `client.profile` when the client has no pipeline project.
- `app.tsx`: render `ClientCard` for `openClientId`.

**Logging:** save errors shown masked; audit rows come from the server.

**Verification**
Проверка: `npx vitest run tests/client-card-ui.test.tsx`
Ожидаемый результат: 5 tab triggers with the Russian labels; editing budget/status/contacts/links calls `clients.save` with the right payload; client without projects edits `client.profile`.

### Task 17: «Чейнджлог и работы» and «Гипотезы и результаты»

**Deliverable**
- `changelog-tab.tsx`: range inputs «от — до» (default last 30 Moscow days), stream toggles (Директ / Панель / Работы), timeline list with stream badges, Direct rows show `objectType:objectId field before → after`, panel rows show entity/field/before/after, work rows show category, title, comment, minutes; summary bar (entries per stream, total minutes, work days, minutes by category); «Добавить работу» opens `work-entry-dialog.tsx` (`worklog.add`, edit/delete via `worklog.update` / `worklog.remove`).
- `hypotheses-tab.tsx`, `hypothesis-dialog.tsx`, `metrics-table.tsx`: list grouped active/closed; create/edit (idea, what changed, campaigns picker from `accounts.campaigns` of the client binding, linked work entries, windows «до / после»); buttons «Снять до» / «Снять после» (`hypotheses.snapshot`), inline manual edit of each metric (`hypotheses.setMetrics`), delta column, close with status + conclusion (`hypotheses.close`); snapshot errors shown with hints (`metrikaScopeHint`, `directBindingMissing`).
- Wire both into `client-card.tsx`.

**Logging:** masked RPC errors.

**Verification**
Проверка: `npx vitest run tests/changelog-ui.test.tsx`
Ожидаемый результат: range change refetches `changelog.list` with `from`/`to`; summary renders totals; add-work dialog sends `durationMin` only when filled.
Проверка: `npx vitest run tests/hypotheses-ui.test.tsx`
Ожидаемый результат: create → snapshot → manual edit → close flow calls the right RPCs; delta renders; closed hypotheses move to the closed group.

### Task 18: «Аналитика и подключения» and «Автоматизации»

**Deliverable**
- `analytics-connections-tab.tsx`: `bindings-editor.tsx` for Direct (account select from `accounts.list`, `clientLogin` from `accounts.clients` for agency accounts, campaign filter by ids/name from `accounts.campaigns`) and Metrika (Yandex accounts only; counter select from `metrika.counters`; goal multi-select from `metrika.goals`; «same as Direct account» shortcut when the Direct account is a Yandex account); saves through `clients.save`. Below, `AnalyticsTab` locked to the client binding with `clientId` (goal names), and `metrika-card.tsx` with visits, bounce rate, conversions for the selected period (`metrika.summary`) and the `metrikaScopeHint` on `metrikaScope`.
- `components/analytics.tsx`: add optional `binding?: { accountId; clientLogin? }` prop that hides the account/login pickers and fixes the request (no change when the prop is absent).
- `src/modules/automation/ui/automations-tab.tsx`: extracted `Projects` from `app.tsx`, filtered to the client's projects: enable switches (project and jobs), `PipelineForm` for edit, «Новая автоматизация» prefilled from the client Direct binding and profile, saved through `projects.save` with `clientId`; «Перенести проект от другого клиента» via `clients.moveProject`; empty state explains that the client works without automation.
- `app.tsx`: remove the leftover legacy tab code (no 6-tab navigation remains).
- Tests: `tests/client-card-ui.test.tsx` (binding editor C4 guard: OhMySEO account not selectable for Metrika; scope hint), new `tests/automations-ui.test.tsx`, and the analytics tests in `tests/app.test.tsx` rendered inside the card (stale-response tests keep their assertions).

**Logging:** masked errors in banners.

**Verification**
Проверка: `npx vitest run tests/client-card-ui.test.tsx`
Ожидаемый результат: the bindings editor saves Direct and Metrika bindings through `clients.save`; an OhMySEO account cannot be selected for Metrika (C4); `metrikaScope` shows `metrikaScopeHint`; the Metrika card shows visits, bounce rate and conversions.
Проверка: `npx vitest run tests/automations-ui.test.tsx`
Ожидаемый результат: the tab lists only the client's projects; a new automation is prefilled from the client binding and saved with `clientId`; a client without projects shows the empty state.
Проверка: `npx vitest run tests/app.test.tsx`
Ожидаемый результат: the analytics tests rendered inside the client card keep their assertions, including the stale-response cases; no 6-tab navigation remains.
Проверка: `npx vitest run tests/i18n.test.ts`
Ожидаемый результат: `en` and `ru` key sets stay identical.

### Task 19: Skills for the client workflow

**Deliverable**
- `skills/direct-panel/SKILL.md`: restructure around the client: «start with `bb direct-queries client brief <client> --json`», how to log work with `--minutes` and `--agent`, how to open/snapshot/close hypotheses, how to read the changelog for a period, Metrika read-only rules and the `metrika:read` hint, unchanged safety rules (no budget changes, `--dry-run` via `pipeline run`). Every `bb direct-queries <sub>` used in `server.ts` stays documented.
- `skills/project-passport/SKILL.md`: note that the passport belongs to the client's pipeline project and clients without a pipeline keep `client.profile` (edit through `clients.save` / the card).

**Logging:** n/a.

**Verification**
Проверка: `npx vitest run tests/panel.test.ts`
Ожидаемый результат: «documents every CLI subcommand» passes with the new `client` subcommand.

### Task 20: Version 0.5.0 and full offline verification

**Deliverable**
- Bump `package.json` and `package-lock.json` (`version` and `packages[""].version`) to `0.5.0`; update `tests/panel.test.ts` expectations.
- Run the complete offline gate and fix regressions in the owning task's files.

**Logging:** n/a.

**Verification**
Проверка: `npm run typecheck`
Проверка: `npm test`
Проверка: `npm run build`
Ожидаемый результат: all three succeed with no skipped new specs.

### Task 21: Documentation checkpoint (`/aif-docs`)

**Deliverable**
- `docs/features/clients-cabinet.md` (new): client entity, dossier, migration, 4 screens + 5 tabs, changelog streams, hypotheses, Metrika read-only, brief contract.
- `docs/api.md`: new RPC methods (`clients.*`, `worklog.*`, `changelog.list`, `hypotheses.*`, `metrika.*`), additive inputs (`projects.save.clientId`, `history.clientLogin/until/campaignIds`, `analytics.clientId`), CLI `client …`, `stats --client`, `history --client-login/--until`.
- `docs/data-model.md`: new tables, indexes, append-only migration order, `cache` namespace `metrika`.
- `docs/architecture.md`, `.ai-factory/ARCHITECTURE.md`, `.ai-factory/DESCRIPTION.md`, `AGENTS.md`, `README.md`, `PROJECT.md`: new `src/modules/*` layout, 4 screens, updated counts; remove the `KeysPanel omits ohmyseoAuth` gotcha; add gotchas (Metrika needs `metrika:read` + reconnect; OhMySEO is Direct-only; a project always belongs to exactly one client).
- `docs/decisions.md`: ADR «Client as the primary entity; KV projects stay the scheduling unit».
- `docs/features/change-history.md`, `docs/features/analytics-and-sheets.md`, `docs/index.md`: cross-links.
- `AGENTS.md` already has uncommitted owner edits on this branch (`git status`: ` M AGENTS.md`); update only the project map lines and keep those edits intact.

**Logging:** n/a.

**Verification**
Проверка: `npx vitest run tests/panel.test.ts`
Ожидаемый результат: docs build nothing, but links resolve (manual check of relative links in the changed files) and the panel test stays green.

## Commit Plan

1. After Tasks 1–4 — `feat(clients): add client entity, migrations and KV project migration`
2. After Tasks 5–7 — `feat(changelog): unified client changelog, work entries and hypotheses`
3. After Tasks 8–9 — `feat(metrika): read-only Yandex Metrika counters, goals and goal names`
4. After Tasks 10–11 — `feat(clients): portfolio, client brief RPC and client CLI`
5. After Tasks 12–15 — `feat(ui): BB primitives, 4-screen shell, clients, pulse, connections and settings`
6. After Tasks 16–18 — `feat(ui): client card with overview, changelog, hypotheses, analytics and automations`
7. After Tasks 19–20 — `chore(release): direct-panel skill for clients and version 0.5.0`
8. After Task 21 — `docs: client management cabinet`

Every commit message ends with the attribution line required by the session (`Co-Authored-By: …`). Run the GitNexus change analysis before each commit (`node .gitnexus/run.cjs detect-changes --scope all --repo .`).

## Definition of Done

- [ ] Exactly 4 top-level screens at full window width («Клиенты», «Пульс автоматики», «Подключения», «Настройки»), built from `components/ui/*` BB primitives and `.dq-*` / `--pk-*` tokens only.
- [ ] Clicking a client opens the card with 5 tabs in the agreed order.
- [ ] A client can be created and maintained without automation; Direct binding (incl. `clientLogin`, campaign filter) and a separate Yandex/Metrika binding can be set; one account may serve both when it is a Yandex OAuth account.
- [ ] Dossier fields (status, budget, target CPA, contacts, agreements, links, Markdown notes) are stored and editable on top of `siteProfile`.
- [ ] Changelog merges 3 streams with «от — до» and shows the period summary with total `durationMin`.
- [ ] Hypotheses support create/edit/close, statuses `testing | worked | failed | cancelled`, auto snapshots «до / после» from Direct/Metrika and manual correction.
- [ ] Metrika read-only: counters, goals, binding, goal names in analytics, visits/conversions/bounce rate, `metrika:read` diagnostics.
- [ ] Existing KV projects migrate automatically and idempotently; all existing `bb direct-queries` commands and RPC methods keep working.
- [ ] Agents get the structured brief and work/hypothesis commands through CLI and RPC; `skills/direct-panel/SKILL.md` documents the workflow.
- [ ] `ohmyseoAuth` status and save are available in «Настройки».
- [ ] No new code calls Direct write methods; no secrets in briefs, audit rows or CLI output.
- [ ] Offline gate passes:
  Проверка: `npm run typecheck`
  Проверка: `npm test`
  Проверка: `npm run build`
- [ ] GitNexus change analysis is clean (not `partial`/`truncated`):
  Проверка: `node .gitnexus/run.cjs detect-changes --scope all --repo .`
- Review: release gate on the pushed branch (requires the owner to approve pushing `feature/client-management-cabinet`; runs Linux, macOS, Windows clean-slate benches).
  Проверка: `test-bench .`
