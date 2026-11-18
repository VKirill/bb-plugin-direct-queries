---
title: Direct Queries — Overview
type: overview
created: 2026-11-18
updated: 2026-11-18
status: active
confidence: medium
tags: [overview, yandex-direct, bb-plugin]
sources:
  - package.json
  - server.ts
  - app.tsx
  - model.ts
  - runner.ts
  - db.ts
  - host.ts
  - components/accounts.tsx
  - components/analytics.tsx
  - components/history.tsx
  - components/pipeline-form.tsx
---

# Direct Queries — Overview

A BB plugin (`bb-plugin-direct-queries`, display title «Панель Яндекс Директ») that manages Yandex Direct accounts, search-query audits, negative keywords, RSYA placements, search bids, keyword growth, analytics, and change history on a Moscow-time schedule.

## What it is

The plugin runs inside the BB host runtime (`package.json:6-23`). It exposes a React panel (`app.tsx:402-404`), a JSON-RPC contract (`server.ts:141-257`), two HTTP OAuth routes (`server.ts:730-791`), a `bb direct-queries` CLI (`server.ts:1016-1340`), and an optional BB Host Agent entry (`host.ts:65-149`) for shell-based legacy projects.

Operators connect Yandex Direct accounts via Yandex OAuth or OhMySEO MCP (`components/accounts.tsx:39-270`), inspect account performance (`components/analytics.tsx:40-377`), configure project pipelines (`components/pipeline-form.tsx:86-701`), monitor daily run status grids (`app.tsx:112-178`), and review Direct and plugin mutations (`components/history.tsx:58-290`).

Two execution modes exist per project (`model.ts:319-348`): built-in TypeScript pipelines (`project.pipeline`) executed directly in the plugin server (`runner.ts:212-242`), and legacy shell-script jobs (`project.jobs`) dispatched to a remote or local BB Host Agent (`runner.ts:243-267`).

## Stack

- Runtime and plugin SDK: Node/BB host `>=0.46`, `@get-bb/plugin-sdk` `0.6.49` (`package.json:6-8,38`)
- Language and validation: TypeScript `^5.7.0`, `zod` `^4.6.5` (`package.json:30,40`)
- UI: React `^19.3.1`, `@radix-ui/react-label` `^2.1.17`, `@radix-ui/react-slot` `^1.3.0`, `class-variance-authority` `^0.7.1`, `clsx` `^2.1.1`, `tailwind-merge` `^3.4.0` (`package.json:31-35,49-50`)
- Database: SQLite via BB storage (`better-sqlite3` `^12.4.1` in tests) (`package.json:45`, `db.ts:1`)
- Test runner: Vitest `^5.0.5`, `@testing-library/react` `^16.3.3`, `jsdom` `^30.1.3` (`package.json:41,44,47`)

## Quick start

```bash
npm install
npm run typecheck
npm test
npm run build
```

See [Deployment](deployment.md) for secret configuration, OAuth registration, and project import steps.

## Where to look next

- [Architecture](architecture.md) — runtime containers, external integrations, and scheduling invariants.
- [API Reference](api.md) — RPC methods, HTTP routes, Host RPC handlers, and `bb direct-queries` CLI commands.
- [Data Model](data-model.md) — SQLite tables, KV store keys, and migrations.
- [Accounts and Auth](features/accounts-and-auth.md) — Yandex OAuth, OhMySEO MCP transport, and secret resolution.
- [Night Pipeline](features/night-pipeline.md) — search-query report, Jev judging, SERP review, Google Sheets upload, and scheduling.
- [Negatives and Library](features/negatives-and-library.md) — negative phrase suggestion, shared sets, and multi-level negative writes.
- [RSYA Placements](features/rsya-placements.md) — ad-network placement scoring and `ExcludedSites` updates.
- [Bids and Keyword Growth](features/bids-and-growth.md) — traffic-ladder bid adjustments and kept-query keyword creation.
- [Analytics and Sheets](features/analytics-and-sheets.md) — performance summaries, recommendations, stats sheets, and weekly spend trees.
- [Change History](features/change-history.md) — write-through audit log and Direct changes feed sync.
- [Conventions](conventions.md), [Testing](testing.md), [Gotchas](gotchas.md), and [Decisions](decisions.md).
