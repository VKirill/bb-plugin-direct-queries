# Yandex Direct Panel (`bb-plugin-direct-queries`)

A BB plugin (`direct-queries`, UI title «Панель Яндекс Директ») that automates Yandex Direct search-query auditing, negative-keyword management, RSYA placement filtering, search bid adjustments, keyword growth, account analytics, Google Sheets reporting, and change history tracking.

## What it does

- **Accounts and Authentication**: Connects Direct accounts via Yandex OAuth or the OhMySEO MCP gateway, supports agency client logins, and resolves API keys from plugin settings or BB Env Catalog. See [Accounts and Auth](docs/features/accounts-and-auth.md).
- **Night Query Pipeline**: Pulls daily search-query reports, reads client decisions from Google Sheets, scores queries against each project's passport using Google `gemini-decision-1` (with TypeSafe Jev fallback), optionally checks Yandex SERP via XMLStock (`00–06` MSK), suggests compact negative phrases, and publishes formatted `YYYY-MM-DD` review tabs. See [Night Pipeline](docs/features/night-pipeline.md).
- **Negative Keywords and Libraries**: Applies approved `"В минус"` decisions to campaign shared negative-keyword sets (`ПЗГО - <campaign>`), campaigns, ad groups, or individual keywords, removing conflicting active keywords when syncing shared sets. See [Negatives and Library](docs/features/negatives-and-library.md).
- **RSYA Placements**: Scores ad-network placements using built-in templates (`safe`, `apps-and-games`, `strict`) plus passport `placement_rules`, publishes the `Площадки` tab, and excludes flagged sites in Direct up to the 1,000-site limit. See [RSYA Placements](docs/features/rsya-placements.md).
- **Search Bids and Keyword Growth**: Adjusts search keyword bids every 6 hours along the auction traffic ladder (without touching campaign budgets) and promotes kept high-impression queries into ad-group keywords at `06:20` MSK. See [Bids and Keyword Growth](docs/features/bids-and-growth.md).
- **Analytics and Reporting Sheets**: Provides per-account spend/click/conversion/CPA dashboards and campaign recommendations, maintains daily keyword statistics and dynamics tabs (`stats-sheet`), and builds collapsible multi-week spend trees (`weekly-tree`). See [Analytics and Sheets](docs/features/analytics-and-sheets.md).
- **Change History**: Records every Direct mutation made by jobs, RPC, CLI, or agents with `before → after` values and syncs manual Direct UI edits hourly with 10-minute echo suppression. See [Change History](docs/features/change-history.md).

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
| **Dashboard** | 7-day Moscow-time status grid per project/job, stage ledger drawer, and manual rerun trigger |
| **Analytics** | Per-account and agency-client KPI totals, daily/campaign/goal breakdowns, and optimization alerts |
| **Projects** | Built-in pipeline editor (passport, campaign filter, SERP, negatives level, schedule, RSYA placements, stats sheet, bids, keyword growth) and legacy job toggles |
| **Accounts** | Yandex OAuth app credentials, redirect URI, connected accounts table, agency client browser, and OhMySEO import |
| **Change history** | Filterable audit log (`job`, `rpc`, `cli`, `agent`, `direct`) with manual Direct sync refresh |
| **Settings** | Secret status & input panel (`Keys`), Telegram bot toggle/chat ID, and morning summary schedule/command |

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
