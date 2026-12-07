---
title: Clients Cabinet, Hypotheses, and Yandex Metrika
type: component
status: active
updated: 2026-12-07
sources:
  - src/modules/clients/
  - src/modules/hypotheses/
  - src/modules/metrika/
  - src/modules/worklog/
---

# Clients Cabinet, Hypotheses, and Yandex Metrika

## Overview

Version `0.5.0` organizes the plugin around the **Client** entity (`src/modules/clients/`). A client can be managed with or without an active automation pipeline, and can link one or more sites/projects, a Yandex Direct account (including `clientLogin` and campaign filters), and a separate Yandex OAuth account + counter for Yandex Metrika.

## Top-Level Navigation & Client Card

The full-width UI (`app.tsx`) has 4 top-level tabs:

1. **Clients** (`clients`): Portfolio view with status (`active`, `onboarding`, `paused`, `archived`), Direct/Metrika bindings, 7-day summary, automation health, active hypotheses count, and last work date.
2. **Automation Pulse** (`pulse`): 7-day Moscow-time run grid across all clients/projects with stage ledger drawer and manual rerun.
3. **Connections** (`connections`): Map of Yandex OAuth and OhMySEO accounts with bound clients, Direct `clientLogin`s, and Metrika counters.
4. **Settings** (`settings`): Secret status & input (`KeysPanel`, including `ohmyseoAuth`), Telegram bot settings, and morning summary schedule.

Clicking a client opens the 5-tab **Client Card**:

- **Overview & Dossier**: Edits status, monthly budget, target CPA, contacts, agreements, links (site, Google Sheet, CRM, chat, workspace folder), and Markdown notes on top of `siteProfile`.
- **Hypotheses & Results**: Manages hypotheses (`testing`, `worked`, `failed`, `cancelled`) with «before / after» metric snapshots from Direct and Metrika (auto-captured or manually adjusted).
- **Changelog & Work**: Unified 3-stream timeline (Direct mutations, panel/dossier audit events, manual/agent work logs with optional `durationMin`) with a «from — to» date range filter and period time summary.
- **Analytics & Connections**: Direct KPIs, Metrika counter binding, human-readable goal names, and basic Metrika metrics (visits, conversions, bounce rate).
- **Automations**: Linked projects, pipelines, schedules, and legacy host jobs.

## KV-to-Client Migration

Existing KV `projects` are automatically migrated into `clients` and `client_projects` on startup/read without losing schedules, passports, change history, or `bb direct-queries` CLI compatibility.

## Yandex Metrika (Read-Only)

`src/modules/metrika/` reads counters and goals via Yandex OAuth (`metrika:read`). OhMySEO accounts are Direct-only. If the OAuth token lacks `metrika:read`, the UI surfaces a clear diagnostic prompting to enable the scope in the Yandex OAuth app and reconnect the account.

## Agent Client Brief

AI agents can fetch a structured client brief (dossier, passport, Direct & Metrika bindings, recent changelog/work summary, and active/completed hypotheses) and record work or hypotheses via `bb direct-queries client brief|work|hypothesis` or the corresponding RPC methods.
