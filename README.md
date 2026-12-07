# Yandex Direct Panel (`bb-plugin-direct-queries`)

A BB plugin (`direct-queries`, UI title «Панель Яндекс Директ») that serves as a full-width client management cabinet for Yandex Direct marketers: managing 2–10+ clients with persistent dossiers, hypothesis tracking («before / after» snapshots), a unified 3-stream changelog with time tracking, Yandex Metrika read-only integration, and automated night search-query auditing, negative-keyword management, RSYA placement filtering, search bid adjustments, keyword growth, and Google Sheets reporting.

## What it does

- **Clients Cabinet & Agent Brief**: Organizes work around the `Client` entity (`active`, `onboarding`, `paused`, `archived`) with 1+ linked sites/projects, separate Direct and Metrika account bindings, a structured dossier (budget, target CPA, contacts, agreements, links, Markdown notes), and a single-command `bb direct-queries client brief` for AI agents. See [Clients Cabinet](docs/features/clients-cabinet.md).
- **Hypotheses & Before/After Snapshots**: Tracks optimization hypotheses (`testing`, `worked`, `failed`, `cancelled`) with automatic or manual «before / after» metric snapshots from Direct and Metrika.
- **Yandex Metrika (Read-Only)**: Lists available Metrika counters and goals via Yandex OAuth (`metrika:read`), binds counters to clients, resolves human-readable goal names in analytics, and shows visits/conversions/bounce rate.
- **Accounts and Authentication**: Connects Direct and Metrika accounts via Yandex OAuth or the OhMySEO MCP gateway (Direct-only), supports agency client logins, and resolves API keys from plugin settings or BB Env Catalog. See [Accounts and Auth](docs/features/accounts-and-auth.md).
- **Night Query Pipeline**: Pulls daily search-query reports, reads client decisions from Google Sheets, scores queries against each project's passport using Google `gemini-decision-1` (with TypeSafe Jev fallback), optionally checks Yandex SERP via XMLStock (`00–06` MSK), suggests compact negative phrases, and publishes formatted `YYYY-MM-DD` review tabs. See [Night Pipeline](docs/features/night-pipeline.md).
- **Negative Keywords and Libraries**: Applies approved `"В минус"` decisions to campaign shared negative-keyword sets (`ПЗГО - <campaign>`), campaigns, ad groups, or individual keywords, removing conflicting active keywords when syncing shared sets. See [Negatives and Library](docs/features/negatives-and-library.md).
- **RSYA Placements**: Scores ad-network placements using built-in templates (`safe`, `apps-and-games`, `strict`) plus passport `placement_rules`, publishes the `Площадки` tab, and excludes flagged sites in Direct up to the 1,000-site limit. See [RSYA Placements](docs/features/rsya-placements.md).
- **Search Bids and Keyword Growth**: Adjusts search keyword bids every 6 hours along the auction traffic ladder (without touching campaign budgets) and promotes kept high-impression queries into ad-group keywords at `06:20` MSK. See [Bids and Keyword Growth](docs/features/bids-and-growth.md).
- **Analytics and Reporting Sheets**: Provides per-account spend/click/conversion/CPA dashboards and campaign recommendations, maintains daily keyword statistics and dynamics tabs (`stats-sheet`), and builds collapsible multi-week spend trees (`weekly-tree`). See [Analytics and Sheets](docs/features/analytics-and-sheets.md).
- **Changelog & Work Tracking**: Combines Direct API/UI mutations (filtered by `clientLogin`), panel/dossier audit events, and manual/agent work logs (`durationMin` + category) with a «from — to» date range filter and period time summary. See [Change History](docs/features/change-history.md).

## Quick start

```bash
npm install
npm run typecheck
npm test
npm run build
```

1. Set credentials in BB Env Catalog or plugin Settings (Yandex OAuth `clientId`/`clientSecret`, `ohmyseoAuth`, Google Decision API key, Google Sheets OAuth credentials, and optional TypeSafe, XMLStock, and Telegram keys). See [Deployment](docs/deployment.md).
2. Connect an account in the **Accounts** tab (Yandex OAuth or OhMySEO import).
3. Create a project in the **Projects** tab (or import JSON via `bb direct-queries import <file>`), fill out its passport, and leave all `apply` flags off initially.
4. Run a dry-run preview before enabling live Direct writes:

```bash
bb direct-queries pipeline run <project-id> --dry-run
bb direct-queries status
```

## UI tabs and settings

| Tab | Purpose |
|---|---|
| **Clients** | Portfolio table/cards with status, Direct/Metrika bindings, 7-day summary, automation health, active hypotheses, and last work date; clicking opens the 5-tab Client Card (Overview & Dossier, Hypotheses & Results, Changelog & Work, Analytics & Connections, Automations) |
| **Automation Pulse** | 7-day Moscow-time status grid across all clients/projects, stage ledger drawer, and manual rerun trigger |
| **Connections** | Yandex OAuth & OhMySEO accounts map with bound clients, Direct `clientLogin`s, and Metrika counters |
| **Settings** | Secret status & input panel (`Keys`, including `ohmyseoAuth`), Telegram bot toggle/chat ID, and morning summary schedule/command |

All scheduled hours run in `Europe/Moscow` (`MSK`). Project configuration keys, CLI commands, and RPC endpoints are documented in [API Reference](docs/api.md) and [Night Pipeline](docs/features/night-pipeline.md).

## Documentation

- [Overview](docs/overview.md) — stack, entry points, and documentation map
- [Architecture](docs/architecture.md) — containers, data flows, and system invariants
- [API Reference](docs/api.md) — RPC methods, HTTP routes, Host RPC, and `bb direct-queries` CLI
- [Data Model](docs/data-model.md) — SQLite tables, KV keys, and migrations
- [Conventions](docs/conventions.md) — codebase layout, TypeScript, CSS, and localization rules
- [Testing](docs/testing.md) — Vitest unit, UI, and live read-only test suites
- [Deployment](docs/deployment.md) — build, secrets setup, OAuth onboarding, and troubleshooting
- [Gotchas](docs/gotchas.md) — known pitfalls and edge cases
- [Decisions](docs/decisions.md) — architectural decision records
