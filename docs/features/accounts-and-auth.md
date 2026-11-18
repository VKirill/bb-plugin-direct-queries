---
title: Accounts, Direct Transports, and Secrets
type: component
created: 2026-11-18
updated: 2026-11-18
status: active
confidence: medium
tags: [accounts, oauth, ohmyseo, yandex-direct, secrets]
sources:
  - yandex-oauth.ts
  - ohmyseo.ts
  - direct.ts
  - secrets.ts
  - server.ts
  - db.ts
  - components/accounts.tsx
  - components/keys.tsx
---

# Accounts, Direct Transports, and Secrets

Connects Yandex Direct accounts via Yandex OAuth or the OhMySEO MCP gateway, manages token refresh and secret fallback, and provides a single `DirectClient` interface over both transports.

## Purpose

Every Direct read, report, and write operation resolves an account record from SQLite and constructs a `DirectClient` (`server.ts:264-279,696-702`) backed by credentials from plugin settings or Env Catalog (`secrets.ts:54-102`).

## How it works

1. Secrets resolve via `createSecrets(bb)`: plugin settings (`bb.settings.define`) are checked first, and empty or missing values fall back to `env-catalog` RPC `env_get_value` (`secrets.ts:69-89`).
2. **Yandex OAuth onboarding**: the UI links to `/oauth/start` (`components/accounts.tsx:134`), which stores a UUID in `oauth_states` and redirects to `oauth.yandex.ru/authorize` with `force_confirm=yes` (`server.ts:730-745`, `yandex-oauth.ts:35-50`).
3. On `/oauth/callback`, `server.ts:750-789` validates and deletes the state token (10-minute TTL), exchanges `code` at `oauth.yandex.ru/token`, fetches `login.yandex.ru/info`, probes `agencyClients()` to set `isAgency`, and upserts the `accounts` row with `source: "yandex"`.
4. **OhMySEO onboarding**: `ohmyseoAccounts` calls MCP tool `list_accounts` on `https://mcp.ohmy-seo.ru/mcp` (`ohmyseo.ts:4,215-232`), and `ohmyseoImport` upserts selected labels into `accounts` with `id = "ohmy:<label>"`, `source = "ohmyseo"`, and empty OAuth tokens (`server.ts:815-837`).
5. **Client construction**: `directClientFactory` builds `createDirectClient` with `ohmyDirectTransport` when `account.source === "ohmyseo"`, or direct HTTP transport against `https://api.direct.yandex.com/json/v5/` otherwise (`server.ts:264-279`, `direct.ts:4,432-445`).
6. **Token refresh**: before each Direct call on a `"yandex"` account, `ensureFresh` refreshes tokens when `expiresAt - now < 24h` (`yandex-oauth.ts:33,147-153`); `"ohmyseo"` accounts skip refresh (`server.ts:294`).
7. **Report polling & transport normalization**: direct HTTP reports send `returnMoneyInMicros: "false"`, `skipReportHeader: "true"`, and `skipReportSummary: "true"` (`direct.ts:371-376`), polling HTTP 201/202 up to `MAX_REPORT_TRIES` (30) and `REPORT_WAIT_BUDGET_MS` (4 minutes) (`direct.ts:7-9,378-406`). OhMySEO transport calls `yandex_direct_api` with `force_refresh: true` (150s timeout), converts `pending`/`201`/`202` into `DirectApiError(202)`, strips quotes/summary lines, and converts micro-currency report columns to rubles (`ohmyseo.ts:5,76-144,237-274`).

### Transport Modes

| Aspect | Yandex OAuth (`source: "yandex"`) | OhMySEO MCP (`source: "ohmyseo"`) | Source |
|---|---|---|---|
| Auth mechanism | Bearer OAuth token + `Client-Login` header | `ohmyseoAuth` header + `account`/`client_login` tool args | `direct.ts:330-335`, `ohmyseo.ts:171,242-245` |
| Token refresh | Auto-refresh `< 24h` before expiry | None (`expiresAt: 0`) | `yandex-oauth.ts:147-153`, `server.ts:294,831` |
| Agency detection | Probed via `agencyClients()` on callback | `isAgency: false` on import | `server.ts:764-770,828` |
| Write safety args | Standard JSON v5 POST | Adds `confirm: true` and `acknowledge_live` | `ohmyseo.ts:256-259` |
| Money units in reports | Rubles (`returnMoneyInMicros: "false"`) | Micros converted to rubles by `normalizeReportTsv` | `direct.ts:373`, `ohmyseo.ts:92-128` |

### Failure behavior

- Missing secret in both settings and Env Catalog throws `MissingSecret(setting, catalog)` (`secrets.ts:33-45,92-95`).
- Direct API errors in `RETRY_CODES` (`52`, `152`, `506`, `1000`) and HTTP `>= 500` retry up to `MAX_RETRIES` (3) with `1000 * attempt` ms backoff (`direct.ts:5-6,355-365`); all other error codes throw `err` (`toError`, `DirectApiError`) immediately (`direct.ts:208-215,354,359`).
- Offline reports still pending after 30 attempts or 4 minutes throw `DirectApiError(0, "report not ready")` with the stable report name so a catch-up run can read the generated report later (`direct.ts:278-313,406,481`).
- Item-level Direct `AddResults`/`UpdateResults`/`DeleteResults` failures throw `DirectItemRejected` in `checkItems` (`direct.ts:217-225`), except `addKeywords` and `setKeywordBids` which split `added`/`ok` from `rejected` (`direct.ts:662-763`).
- OhMySEO HTTP `401`/`403` throws `OhmyError(..., "auth")`; aborted calls after 150s throw `OhmyError("ohmyseo timeout after 150s")` (`ohmyseo.ts:185-210`).

## Business rules

- **11 registered secrets**: `yandexClientId`, `yandexClientSecret`, `decisionKey`, `typesafeKey`, `xmlstockUser`, `xmlstockKey`, `googleClientId`, `googleClientSecret`, `googleRefreshToken`, `telegramBotToken`, `ohmyseoAuth` (`secrets.ts:4-31`).
- **Redirect URI derivation**: built from `(bb.server.experimental_appUrl ?? bb.server.loopbackBaseUrl) + "/api/v1/plugins/" + bb.pluginId + "/http/oauth/callback"` (`server.ts:259-262`).
- **Stable report naming**: `stableReportName` hashes `ReportType`, `DateFrom`, `DateTo`, `FieldNames`, `Filter`, `Goals`, `AttributionModels`, `part`, and `clientLogin` into a 12-char SHA-1 suffix so retries and catch-ups reuse queued Direct reports (`direct.ts:278-304`).
- **Batching and pagination**: `paged` follows `LimitedBy` in pages of `10000` (`direct.ts:10,450-465`); campaign criteria queries batch at `10` (`CRITERIA_BATCH`), ID lookups/mutations at `1000` (`IDS_BATCH`), and `changes.check` at `3000` (`CHANGES_BATCH`) (`direct.ts:11-13`).

## Public API or commands

- RPC methods (`accounts.*`, `ohmyseoAccounts`, `ohmyseoImport`, `oauth.redirectUri`, `secrets.status`) and OAuth HTTP routes are documented in [API Reference](../api.md).
- UI panels live in `AccountsTab` (`components/accounts.tsx:39-270`) and `KeysPanel` (`components/keys.tsx:31-92`).

| Export | Location | Purpose |
|---|---|---|
| `createSecrets`, `SECRET_NAMES`, `CATALOG_NAMES`, `MissingSecret` | `secrets.ts:4-103` | Secret resolution and Env Catalog mapping |
| `authorizeUrl`, `exchangeCode`, `refreshToken`, `userInfo`, `ensureFresh` | `yandex-oauth.ts:35-153` | Yandex OAuth 2.0 client |
| `createOhmyClient`, `ohmyDirectTransport`, `OHMYSEO_MCP_URL`, `OHMY_CALL_TIMEOUT_MS` | `ohmyseo.ts:4-5,153-275` | OhMySEO MCP JSON-RPC/SSE client and Direct transport |
| `createDirectClient`, `DirectApiError`, `DirectItemRejected`, `ALL_CAMPAIGN_STATES` | `direct.ts:15-22,100-122,432-1127` | Direct JSON v5 client and report wrapper |

## Gotchas

- `normalizeReportTsv` converts micro-currency fields (`Cost`, `CostPerConversion`, `Revenue`, etc.) to rubles **only** when every TSV header cell is recognized in `fields`; `performanceReport` boxes goal `FieldNames` as `new String(field)` to bypass strict array inclusion while keeping JSON serialization unchanged (`ohmyseo.ts:110-128`, `direct.ts:1062-1069`).
- `accounts.list` returns `publicAccount` (`db.ts:452-468`) without tokens, and the UI table displays `—` whenever `a.source === "ohmyseo"` (`components/accounts.tsx:186-190`) instead of reading `expiresAt` (`0`).

<!-- lane-pilot:backlinks -->
## Referenced by

- [Architecture](../architecture.md)
- [Direct Queries — Overview](../overview.md)
