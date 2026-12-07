<!-- bb-project-folders:agents:start -->
# Section Context

- Follow the root `BB-сервис` standards: Structured Modules (Technical Layer), `test-bench` 3-OS verification, GitHub-only production installs, and English system docs.
- Read `.ai-factory/DESCRIPTION.md`, `.ai-factory/ARCHITECTURE.md`, and `.ai-factory/rules/base.md` before changing code.
- Store chat outputs in `.bb/chats/<thread-id>/` (`artifacts/`, `notes/`, `tmp/`); never edit `thread.json` or `history/`.
<!-- bb-project-folders:agents:end -->

# AGENTS.md

> Project map for AI agents. Keep it factual and update it when the structure changes significantly; details live in `.ai-factory/DESCRIPTION.md`.

## Project Overview

`bb-plugin-direct-queries` (v0.5.0, plugin ID `direct-queries`, UI title «Панель Яндекс Директ») is a BB plugin that serves as a client management cabinet for Yandex Direct marketers and automates Yandex Direct on a Moscow-time schedule: OAuth/OhMySEO accounts, Yandex Metrika read-only integration, client dossiers, hypotheses with before/after snapshots, unified 3-stream changelog, night search-query judging, negative keywords, RSYA placements, search bids, keyword growth, analytics, and Google Sheets reports.

## Tech Stack

- **Programming language:** TypeScript (ESM, `strict`, `ES2022`)
- **Framework:** BB Plugin SDK `@get-bb/plugin-sdk` 0.6.49 (`server.ts`, `host.ts`, `app.tsx`), React 19, `zod` 4
- **Database:** BB plugin SQLite (`bb.storage.database()`, `MIGRATIONS` in `db.ts`) + BB KV; `better-sqlite3` in tests
- **ORM:** none (typed helpers in `db.ts`)
- **Tests:** Vitest 5 + jsdom + Testing Library

## Project Structure

```
direct-queries/
├── server.ts            # BB server entry: RPC methods, OAuth routes, cron (tick, history-sync), CLI, serial() queue
├── host.ts              # BB host-agent entry (start, status, tail, notify) for legacy shell jobs
├── app.tsx / app.css    # BB UI entry: navPanel with 4 top-level tabs + 5-tab Client Card, .dq-* styles
├── src/modules/         # Structured Modules: clients, worklog, hypotheses, metrika, automation, settings
├── *.ts (root)          # Legacy flat domain modules: model, db, runner, pipeline, direct, ohmyseo, judge, negatives, placements, bids, analytics, history, ...
├── components/          # Shared React panels (accounts, analytics, history, keys, pipeline-form) + ui/ primitives (shadcn + @bb)
├── lib/utils.ts         # UI classname helper
├── skills/              # Bundled agent skills: direct-panel, placement-filters, project-passport
├── assets/              # Plugin icon and logos
├── tests/               # 38 offline Vitest specs, fixtures/, live/ (opt-in read-only)
├── docs/                # Architecture, API, data model, features/, conventions, testing, deployment, ADRs, gotchas
└── .ai-factory/         # AI Factory context (description, architecture, rules, config)
```

## Key Entry Points

| File | Purpose |
|---|---|
| `server.ts` | BB server entry (`bb.server`): `rpcContract`, `/oauth/start` + `/oauth/callback`, `tick` / `history-sync` schedules, `bb direct-queries` CLI, `serial()` write queue |
| `host.ts` | BB host entry (`bb.host`): `hostContract` for legacy shell `project.jobs` |
| `app.tsx` | BB UI entry (`bb.app`): top-level tabs `clients`, `pulse`, `connections`, `settings` + 5-tab Client Card |
| `db.ts` | SQLite `MIGRATIONS`, `applyMigrations`, typed persistence helpers |
| `model.ts` | Zod schemas for projects, pipelines, settings, ledger rows, passports |
| `pipeline.ts`, `runner.ts` | Night query pipeline (`PipelineDeps`, `maskText`, `isNightExportRunning`) and scheduler |
| `secrets.ts` | `createSecrets` — resolves credentials from settings and `bb env-catalog` |
| `package.json` | Scripts (`test`, `typecheck`, `build`), BB manifest, engines |

## Commands

```sh
npm run typecheck                                # tsc --noEmit
npm test                                         # vitest run (excludes tests/live/**)
npm run build                                    # bb plugin build
npx vitest run --config vitest.live.config.ts    # opt-in read-only live checks (needs env-catalog secrets)
test-bench .                                     # 3-OS clean-slate bench (Linux, macOS, Windows) on the pushed commit
```

Production installs on the live BB hub come from GitHub only (`bb plugin install git:https://github.com/VKirill/bb-plugin-direct-queries.git@<tag>`); never leave a local `path:` install.

## Documentation

| Document | Path | Description |
|---|---|---|
| README | [README.md](README.md) | Features, UI tabs, quick start |
| Project reference | [PROJECT.md](PROJECT.md) | Runtime identity, invariants, gotchas |
| Docs hub | [docs/index.md](docs/index.md) | Entry point to all docs |
| Architecture | [docs/architecture.md](docs/architecture.md), [docs/overview.md](docs/overview.md) | Runtime containers, data flows |
| API & data | [docs/api.md](docs/api.md), [docs/data-model.md](docs/data-model.md) | RPC, HTTP, host RPC, CLI; SQLite tables, KV keys |
| Features | [docs/features/](docs/features/night-pipeline.md) | Accounts, night pipeline, negatives, placements, bids, analytics, history |
| Engineering | [docs/conventions.md](docs/conventions.md), [docs/testing.md](docs/testing.md), [docs/deployment.md](docs/deployment.md), [docs/decisions.md](docs/decisions.md), [docs/gotchas.md](docs/gotchas.md) | Conventions, tests, release, ADRs, gotchas |

## AI Context Files

| File | Purpose |
|---|---|
| AGENTS.md | This project map for AI agents |
| [.ai-factory/DESCRIPTION.md](.ai-factory/DESCRIPTION.md) | Project specification and tech stack |
| [.ai-factory/ARCHITECTURE.md](.ai-factory/ARCHITECTURE.md) | Architecture decisions and guidelines (Structured Modules, Technical Layer) |
| [.ai-factory/rules/base.md](.ai-factory/rules/base.md) | Detected coding conventions and invariants |
| [.ai-factory/config.yaml](.ai-factory/config.yaml) | AI Factory language, paths, workflow, and git settings |
| CLAUDE.md | Claude Code entry: imports `@AGENTS.md` plus the GitNexus block |

## Agent Rules

- Never combine shell commands with `&&`, `||`, or `;` — run each command separately.
  - Wrong: `git checkout main && git pull`
  - Right: first `git checkout main`, then `git pull origin main`
- All KV/SQLite-mutating RPCs, CLI writes, and cron ticks go through `serial(...)` in `server.ts`; never run two pipelines on one project concurrently.
- Live Direct writes require `!dryRun` and the job `apply` flag; `DirectClient` never mutates budgets; empty campaign selection aborts.
- Schedules and windows use `Europe/Moscow` (`slots.ts`); keep `en`/`ru` keys in `i18n.ts` identical.
- Known gotchas: `bb direct-queries run` has no `--dry-run` (use `pipeline run --dry-run`); the `judge` cache is not invalidated on passport edits.
