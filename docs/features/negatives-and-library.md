---
title: Negatives, Phrase Suggestion, and Shared Libraries
type: component
created: 2026-11-18
updated: 2026-11-18
status: active
confidence: medium
tags: [negatives, shared-sets, library-sync, yandex-direct]
sources:
  - negatives.ts
  - library.ts
  - apply-negatives.ts
  - pipeline.ts
  - model.ts
  - history.ts
  - server.ts
---

# Negatives, Phrase Suggestion, and Shared Libraries

Detects negative candidates without colliding with relevant queries, proposes compact negative phrases via Jev or rule-based fallback, and writes approved `"В минус"` decisions to Direct shared negative sets (`library`), campaigns, ad groups, or keywords.

## Purpose

Prevents wasted search spend by safely extracting negative phrases from irrelevant queries and synchronizing them into Yandex Direct according to the project's chosen `negatives.level` (`model.ts:77,121-125`).

## How it works

1. **Candidate extraction (`negativeCandidates`)**: groups audit rows by `(CampaignId, AdGroupId)`, builds a protected query set from `"релевантен"` queries and `"проверить"` queries not flagged by SERP, flags `"нерелевантен"` or SERP `"кандидат в минуса"` queries, checks word-subset overlap (`overlaps`) against protected queries, and marks `> 7` word queries as `"не предлагать: более 7 слов"` (`negatives.ts:65-128`).
2. **Compact phrase suggestion (`suggestPhrases`)**: generates up to 11 candidate fragments (`phraseCandidates` + `rulePhrase` fallback: 6–9 digit model numbers, 3–5 digit numbers paired with non-generic neighbors, single non-stop words, adjacent bigrams, and the full query), checks `"neg"` cache keyed by `NEGATIVE_PHRASE_VERSION` (`"2026-09-23-v1"`), and asks Jev in batches of 10 to pick the shortest safe negative phrase (`negatives.ts:7,146-298`).
3. **Sync trigger**:
   - During `night-export` (`library` stage), if `negatives.level === "library"`, approved `"minus"` feedback runs through `planLibrarySync` and `applyLibrarySync`; otherwise `applyNegatives` handles `"campaign"`, `"adgroup"`, or `"keyword"` (`pipeline.ts:517-566`).
   - Standalone `library-sync` runs every 4 hours when `library.enabled` and `negatives.level === "library"` (`model.ts:241-255`), pulls fresh sheet decisions, updates the `"В библиотеке"` sheet column, and syncs shared sets (`pipeline.ts:667-724`).
4. **Shared library planning (`planLibrarySync` & `applyLibrarySync`)**: names sets `ПЗГО - <campaign>` (replacing `"—"` with `"-"`, plus `" 2"`, `" 3"` up to `MAX_PARTS = 3`), deduplicates via `directSafe`, `phraseKey` (sorting words, folding `ё`→`е`, stripping leading `!` and intra-word `-`), and `covered`/`dropRedundant`, splits across `4096`-char parts, attaches up to `MAX_SETS_PER_GROUP = 3` sets per ad group, and finds conflicting active keywords via `keywordConflicts` (`sameWord` prefix + `WORD_ENDINGS` check) to delete (`library.ts:6-16,93-380`).
5. **Direct-level planning (`applyNegatives`)**: merges approved phrases into campaign negatives (`20000` chars), ad-group negatives (`4096` chars), or appends ` -word` minus-words onto matched keywords (`4096` chars), falling back to ad-group negatives for multi-word phrases or unmatched queries (`apply-negatives.ts:9-11,154-402`).
6. All Direct mutations pass through `withHistory` (`server.ts:407-427`) to record `before → after` rows in `change_history` (see [Change History](change-history.md)).

### Negative Application Levels

| Level (`negatives.level`) | Target in Direct | Character Limit | Standalone `library-sync` job | Source |
|---|---|---|---|---|
| `"library"` (default) | `NegativeKeywordSharedSets` (`ПЗГО - <campaign>`) + group attachment + conflicting keyword deletion | `4096` chars per set, max `3` sets (`MAX_PARTS`) | Enabled when `library.enabled` | `library.ts:6-8,214-220,244-361`, `model.ts:241` |
| `"campaign"` | `Campaign.NegativeKeywords` | `20000` (`CAMPAIGN_NEGATIVES_CHAR_LIMIT`) | Not created | `apply-negatives.ts:9,154-182`, `model.ts:241` |
| `"adgroup"` | `AdGroup.NegativeKeywords` | `4096` (`GROUP_NEGATIVES_CHAR_LIMIT`) | Not created | `apply-negatives.ts:10,184-214`, `model.ts:241` |
| `"keyword"` | Appends ` -word` to matched `Keyword.Keyword`; multi-word/unmatched fall back to `adgroup` | `4096` (`KEYWORD_CHAR_LIMIT`) | Not created | `apply-negatives.ts:11,252-323`, `model.ts:241` |

### Failure behavior

- If Jev fails or returns an invalid option in `suggestPhrases`, it falls back to `options[0]` (the rule-based `fallback` phrase) with `probability: 0, confidence: 0` (`negatives.ts:221-294`).
- In `applyLibrarySync` and `applyNegatives` (campaign level), a `DirectItemRejected` error skips only the rejected campaign and records it in `skippedCampaigns` so remaining campaigns still apply (`library.ts:366-376`, `apply-negatives.ts:336-350`).
- Other errors on shared sets, ad groups, or keywords are appended to `result.errors` (`library.ts:373-375`, `apply-negatives.ts:357-368`).
- `library-sync` skips immediately when `isNightExportRunning(project.id)` is true (`pipeline.ts:686-692`).

## Business rules

- **Direct-safe sanitization (`directSafe`)**: removes characters outside `[\p{L}\p{N}\s\-+!\[\]".]` and `_`, breaks decimal points with `> 2` trailing digits (such as article numbers) into spaces, and strips stray hyphens (`negatives.ts:132-143`).
- **Character limit measurement (`phraseLength`)**: counts characters after stripping whitespace and operators `[-+!\[\]"()]` (`library.ts:152-154`).
- **Redundancy elimination (`dropRedundant` & `covered`)**: drops longer plain phrases whose word set is a superset of an existing shorter plain phrase; phrases containing Direct operators (`!`, `[`, `]`, `"`, `+`) are never auto-dropped as subsets (`library.ts:91,188-212`).
- **Conflict detection (`keywordConflicts`)**: deletes an existing keyword only when every word in an approved negative matches at least one positive word of the keyword via exact match (`yo`→`e` folded) or shared Russian stem (`cut >= 3`) where both suffixes belong to `WORD_ENDINGS` (`library.ts:10-16,128-146`).
- **Apply gating**: `negatives.apply` defaults to `library.apply` (`model.ts:168-171`), and `library.apply` has no default in `pipelineSchema` (`model.ts:109-112`).

## Public API or commands

- Triggered via `night-export` or `library-sync` jobs (`bb direct-queries run <project> library-sync` or `pipeline run`). See [API Reference](../api.md).

| Export | Location | Purpose |
|---|---|---|
| `negativeCandidates`, `suggestPhrases`, `directSafe`, `rulePhrase`, `phraseCandidates` | `negatives.ts:65-298` | Candidate detection and Jev negative-phrase selection |
| `planLibrarySync`, `applyLibrarySync`, `phraseKey`, `keywordConflicts`, `splitParts`, `dropRedundant` | `library.ts:97-380` | Shared negative-keyword set planner and applier |
| `applyNegatives` | `apply-negatives.ts:372-402` | Campaign, ad-group, and keyword negative-phrase applier |

## Gotchas

- `libraryName` and `planLibrarySync` hardcode the `"ПЗГО - "` prefix on shared negative set names (`library.ts:214-216,244-247`).
- On `"keyword"` level, `applyNegatives` appends ` -word` only when `words(item.phrase).length === 1` and at least one keyword in scope contains all words of `item.query`; all multi-word negative phrases fall back to ad-group `NegativeKeywords` (`apply-negatives.ts:271-276`).
- `runPipeline` attaches `approved` negatives without `campaignId` when calling `syncLibrary` (`pipeline.ts:552-554`), so all `"minus"` feedback phrases sync into every campaign's `"ПЗГО - ..."` library.

<!-- lane-pilot:backlinks -->
## Referenced by

- [Architecture](../architecture.md)
- [Night Pipeline, Judge, SERP, and Scheduler](night-pipeline.md)
- [Direct Queries — Overview](../overview.md)
