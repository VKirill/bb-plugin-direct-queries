---
title: Deployment and Configuration
type: deployment
created: 2026-11-18
updated: 2026-11-18
status: active
confidence: high
tags: [deployment, configuration, build, secrets, oauth]
sources:
  - package.json
  - secrets.ts
  - server.ts
  - host.ts
  - model.ts
  - seed.ts
  - db.ts
  - direct.ts
  - ohmyseo.ts
  - judge.ts
  - serp.ts
  - sheets.ts
  - runner.ts
  - i18n.ts
  - components/accounts.tsx
  - components/keys.tsx
  - components/pipeline-form.tsx
  - components/plugin-id.ts
---

# Deployment and Configuration

How to install dependencies, verify and build the BB plugin bundle, configure required secrets, connect Direct accounts, and import project definitions.

## Prerequisites

- Node.js with `@types/node` `^22.0.0` compatibility (`package.json:39`)
- BB runtime `>=0.46` and `@get-bb/plugin-sdk` `>=0.6.49` (`package.json:6-8`)
- Credentials stored in plugin settings (`AccountsTab` in `components/accounts.tsx:94-110`, `KeysPanel` in `components/keys.tsx:31-90`) or resolved via `CATALOG_NAMES` and `createSecrets` from `env-catalog` (`secrets.ts:19-31,54-89`):

| Plugin setting key | Env Catalog variable | Used by | Source |
|---|---|---|---|
| `yandexClientId` | `DIRECT_QUERIES_YANDEX_CLIENT_ID` | Yandex OAuth `/oauth/start`, `/oauth/callback`, token refresh | `secrets.ts:20`, `server.ts:295,734,759` |
| `yandexClientSecret` | `DIRECT_QUERIES_YANDEX_CLIENT_SECRET` | Yandex OAuth code exchange and token refresh | `secrets.ts:21`, `server.ts:296,760` |
| `ohmyseoAuth` | `OHMY_SEO_MCP_AUTH` | OhMySEO MCP gateway `Authorization` header | `secrets.ts:30`, `ohmyseo.ts:171`, `server.ts:268` |
| `decisionKey` | `GEMINI_API_KEY_AISTUDIO` | Google `gemini-decision-1` query/negative/bid judge | `secrets.ts:22`, `judge.ts:318` |
| `typesafeKey` | `TYPESAFE_API_KEY` | Optional TypeSafe `jev-1.13.0` fallback judge | `secrets.ts:23`, `judge.ts:301` |
| `xmlstockUser` | `XMLSTOCK_USER` | XMLStock SERP XML queries | `secrets.ts:24`, `serp.ts:166` |
| `xmlstockKey` | `XMLSTOCK_KEY` | XMLStock SERP XML queries | `secrets.ts:25`, `serp.ts:166` |
| `googleClientId` | `GOOGLE_SHEETS_CLIENT_ID` | Google Sheets & Drive OAuth refresh | `secrets.ts:26`, `sheets.ts:198` |
| `googleClientSecret` | `GOOGLE_SHEETS_CLIENT_SECRET` | Google Sheets & Drive OAuth refresh | `secrets.ts:27`, `sheets.ts:199` |
| `googleRefreshToken` | `GOOGLE_SHEETS_REFRESH_TOKEN` | Google Sheets & Drive OAuth refresh | `secrets.ts:28`, `sheets.ts:200` |
| `telegramBotToken` | `TG_AIVECH_BOT` | Morning summary delivery via Telegram Bot API | `secrets.ts:29`, `server.ts:518-525` |

## Deploy Procedure

1. Install dependencies:

```bash
npm install
```

2. Run typecheck and unit tests (`package.json:25-26`):

```bash
npm run typecheck
npm test
```

3. Build the plugin bundle (`package.json:27`):

```bash
npm run build
```

4. Register the built plugin in BB (`package.json:10-23` defines `server: ./server.ts`, `host: ./host.ts`, `app: ./app.tsx`, and `assets/` branding).
5. Configure secrets either via BB's `env-catalog` plugin using the table above, or via the UI under **Accounts** (`yandexClientId`, `yandexClientSecret`, `components/accounts.tsx:94-110`) and **Settings → Keys** (`components/keys.tsx:15-89`).
6. Connect Direct accounts in the **Accounts** tab:
   - For Yandex OAuth: copy the **Redirect URI** shown in the UI (`oauth.redirectUri`, `<origin>/api/v1/plugins/<pluginId>/http/oauth/callback`, `server.ts:259-262`), add it to your app on `oauth.yandex.ru` with Direct API permissions (`i18n.ts:54`), and click **Sign in with Yandex** (`components/accounts.tsx:134-136`).
   - For OhMySEO: ensure `ohmyseoAuth` (`OHMY_SEO_MCP_AUTH` in `secrets.ts:15,30`) is set, click **Load from OhMySEO** (`loadOhmy`), check accounts, and click **Import** (`importOhmy`) (`components/accounts.tsx:227-266`).
7. Create or import projects:
   - Create built-in pipeline projects in the **Projects** tab (`components/pipeline-form.tsx:86-701`), or import JSON (`{ projects, settings? }`) via CLI (`server.ts:1196-1215`):

```bash
bb direct-queries import projects.json
```

8. Keep `apply` switches (`library.apply`, `negatives.apply`, `placements.apply`, `bids.apply`, `keywordGrowth.apply`) disabled (`false`) until dry runs pass.

## Verify

1. Confirm secret availability in **Settings → Keys** (`secrets.status`, `server.ts:992`).
2. Run a dry-run night pipeline for a configured project (`server.ts:1100-1125`):

```bash
bb direct-queries pipeline run <project-id> --dry-run
```

3. Check the 7-day status grid and morning line preview (`server.ts:1075-1086,1180-1195`):

```bash
bb direct-queries status
bb direct-queries morning --dry-run
```

## Rollback

- Toggle off Direct write flags (`library.apply`, `negatives.apply`, `placements.apply`, `bids.apply`, `keywordGrowth.apply` in `model.ts:111,124,131,153,160`) or run CLI `enable`/`disable` (`server.ts:1164-1179`):

```bash
bb direct-queries disable <project-id>
```

- Back up and restore project/settings JSON via `export` / `import` (`server.ts:1196-1222`):

```bash
bb direct-queries export > backup.json
bb direct-queries import backup.json
```

- Review `bb direct-queries history` (`server.ts:1126-1163`) for `before` values of any applied Direct mutations.

## Troubleshooting

- **`Missing setting <name> (Env Catalog <VAR>)`** (`MissingSecret` in `secrets.ts:33-45`): set the secret in **Settings → Keys** (or **Accounts** for Yandex OAuth). Because `KEY_ROWS` (`components/keys.tsx:15-24`) omits `ohmyseoAuth` (`secrets.ts:15,30`), set `OHMY_SEO_MCP_AUTH` in `env-catalog` or write `ohmyseoAuth` via `PUT /api/v1/plugins/<pluginId>/settings` (`components/plugin-id.ts:11-17`).
- **`Invalid or expired OAuth state`** (`server.ts:755`): `/oauth/callback` was opened > 10 minutes after `/oauth/start` or replayed (`db.ts:225-237`); restart from **Sign in with Yandex**.
- **`report not ready`** (`reportNotReady` in `direct.ts:306-313`): Direct kept the offline report queued beyond 4 minutes (`REPORT_WAIT_BUDGET_MS` in `direct.ts:9`); `stableReportName` is deterministic (`direct.ts:278-304`), so a later catch-up slot (`[4, 6, 9, 12]` MSK) or rerun reads the finished report.
- **Host job `host <id> unreachable`** (`runner.ts:261`): verify the BB Host Agent is running and `cwd` is an existing absolute directory (`host.ts:69-71`).

<!-- lane-pilot:backlinks -->
## Referenced by

- [Direct Queries — Overview](overview.md)
