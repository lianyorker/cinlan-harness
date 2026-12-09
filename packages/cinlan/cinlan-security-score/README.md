---
description: "Security machine score: the 25 score points as data, the dedup and cap engine, the score hits recorded against observed evidence, the board, and the operator's human score."
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-score

English | [中文](README.zh.md)

## Summary
Use this package to score what an engagement actually achieved. The Host service owns the score points, records score hits against observed evidence, computes the board that decides which hits count, and keeps the operator's human score apart from it; the session entry offers the model two tools: `security_score_record`, which is guarded, and `security_score_board`, which reads this machine's ledger only.
## Table of Contents
- [Use this package](#use-this-package)
- [Score points](#score-points)
- [The engine](#the-engine)
- [Evidence and the acceptance wording](#evidence-and-the-acceptance-wording)
- [The board](#the-board)
- [The human score](#the-human-score)
- [Session entry](#session-entry)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
Mount the Host service beside `@cinlan/clh-cinlan-security-store` and `@cinlan/clh-cinlan-security-scope`, and mount `@cinlan/clh-cinlan-security-score/session` only in the context whose calls it should offer — an Agent's setup context or a preset row. The service registers no tool and no `tools/pre-execute` listener of its own.
| Method | Returns | Purpose |
|---|---|---|
| `listScorePoints()` | `readonly ScoreRule[]` | The points this deployment runs with: the ledger's rows overlaid by `scorePoints` |
| `saveScorePoint({ ruleCode, name?, tiers?, cap?, dedupScope?, confirm?, enabled? })` | `ScoreRule` | Stores one definition; an omitted field keeps the stored value |
| `recordScoreHit({ engagementId, ruleCode, points, quantity?, target, evIds, notes?, proof?, replay?, script?, …, grantId? })` | `ScoreHitRecord` | Records one hit after the rule, tier, acceptance, and evidence checks |
| `board(engagementId)` | `ScoreBoard` | The machine score: every hit with its verdict, the totals, the caps, the buckets, and what is left to a human |
| `recordHumanScore(engagementId, { r, s, e, p, o, opsecDeductions, notes? })` | `HumanScoreView` | Records the operator's score with the grade it earns |
| `getHumanScore(engagementId)` | `HumanScoreView \| undefined` | Reads the operator's score |

Every method validates its own arguments in the operation that writes. The score point must exist and be enabled, the points must be one of its tiers, `quantity` must be a positive whole number, `target` must be a bare host, and the hit must answer the acceptance wording the point requires. The ledger then refuses a hit whose evidence holds no `observed`, active row of the same engagement. The engagement must already exist.
### Deployment knobs
`maxBoardHits` is the largest number of hits one board may cover, defaulting to 5000, and `maxBoardBytes` the largest board in bytes of JSON, defaulting to 4194304; a larger engagement fails with `SECURITY_SCORE_BOARD_TOO_LARGE` instead of being cut. `scorePoints` is a list of entries that override, disable, or add to the factory points; an entry that names a code no point carries must declare its `name`, `tiers`, `cap`, and `dedupScope`. `humanWeights` names the five stages and the most each can earn, and `opsecDeductions` the violations the human score deducts. A configuration the rules reject fails the load with `SECURITY_SCORE_CONFIG_INVALID`.

<a id="score-points"></a>
## Score points
The 25 factory points are data: the 18 access points, the 4 network-boundary points, and the 3 bonus points that are scored apart from the access they build on. Each row carries its rule code, its name, its interface group, the tier values a hit may record, its cap, its dedup scope, and its acceptance wording. The points are seeded into the ledger's `score_point` table on the first call of a service instance; a row the ledger already holds is never overwritten, so a definition a deployment edited survives every later seeding. An entry in `scorePoints` is applied again on every read, so it takes precedence over the stored row.

A hit records the tier it actually reached. Where the rule table gives a point several tiers, all of them are accepted. The `ai-agent` point is a 100–500 interval in the rule table with 100 as its default and no tier list, so its tier list holds every whole number of that interval.

Score points are edited through `Config` and `saveScorePoint()` only. There is no model tool for it: a model that could edit its own scoring rules could give itself points.
### A rule code no point carries
A hit can only be recorded against a point the ledger holds and the deployment has enabled; anything else fails with `SECURITY_SCORE_RULE_UNKNOWN` or `SECURITY_SCORE_RULE_DISABLED`. A row that is already in the ledger under a rule code no point carries — a row of an older ledger, or a point a deployment removed — is still decided by the board, under the legacy rules: no cap, and the dedup scope the reference ledger gave that code, which is `service` for `web-account-user`, `web-account-admin`, and `db-access` and `none` for every other code. Such a hit is also listed for a human under G8.

<a id="the-engine"></a>
## The engine
The engine is one pure module, and the board tool, the report, and the Remote namespace all read their totals from it. It decides a hit in two phases.

1. **Deduplication.** A hit that never counts is set aside first: a revoked hit, a self-created hit, and a hit of a disabled point take no part in any bucket and no part in any cap. Every other hit competes in one bucket per (score point, scope key). The bucket's winner is the hit with the highest effective points, and the smaller id when two tie; the others are `capped-dedup` and name the winner.
2. **Cap.** The hits that are still open are grouped per score point and accumulated in descending points, the smaller id first on a tie. A hit whose points would take the group past the cap is `capped-cap`; a point whose cap is zero or less has no cap.

The scope key depends on the point's dedup scope. `service` uses the service key: the declared `serviceKey` when it names one, then the target, written `t<host[:port]>`; a scheme without a port takes that scheme's default port, so `http://h/x` and `http://h:80/y` are one service, while a bare host keeps no port, because inventing 80 or 443 would merge two different services; a hit with neither target nor service falls back to its asset, written `a<asset>:<port>`, and has no key without one. `system` combines the system name, else the asset's own name, with the service key, so one system on one service keeps its highest privilege. `target` gives the whole engagement one hit per point. `none` accumulates every hit.

The defensive choice is the reference implementation's own: a hit that cannot be told apart from another one is not deduplicated. A `service` hit without a service key and a `system` hit without any of its three identifiers each count on their own, because merging two hits that cannot be proven to be the same result silently eats a real result.

The effective points of a hit are its tier value, once per unit (G4), times its multiplier. G5 doubles a hit whose `dataScale` is `large` — more than 100 million rows or 10 TB of important data, or a knowledge base. G6 triples a hit reached over IPv6, whether the hit declares it or its host is an IPv6 literal. The cap still applies to the product, so a multiplier never lifts a cap.
### G2 and G8
G2 — data results scored by their importance — and G8 — the catch-all clause for results no point covers — have no automatic scoring. G2 has no field a hit could carry and no point in the table, so the report states it and leaves it to a human. G8 is reported per hit whose rule code names no point, and the machine score keeps the legacy total meanwhile.

<a id="evidence-and-the-acceptance-wording"></a>
## Evidence and the acceptance wording
"No evidence, no score" is a write-time check, not a convention: every `evIds` entry must be an evidence row of the hit's own engagement, and at least one of them must be `observed` and still active. A hit whose cited evidence was contradicted is revoked the next time the board is computed, and stays revoked.

Each point also carries its acceptance wording: `need` is what counts as having it, `proof` the material that proves it, `replay` the entry that reproduces it, and `script` the action a reviewer can copy. A hit answers `need` in `notes`, `proof` in `proof`, `replay` in `replay`, and `script` in `script`; a field the point leaves empty is not asked for. An unanswered field fails with `SECURITY_SCORE_CONFIRM_MISSING` and names the field and the argument it travels in.

<a id="the-board"></a>
## The board
`board(engagementId)` returns the total, every hit with its verdict — `counted`, `capped-dedup`, `capped-cap`, `revoked`, `self-created`, or `rule-disabled` — the totals per point and per interface group, the cap usage of every group that has a cap, the buckets in which more than one hit competed, the number of active evidence rows that are still `claimed` or `inferred`, and the items a human still has to decide. The board never carries a human score.

<a id="the-human-score"></a>
## The human score
The human score is the operator's judgement of one task's quality: five stage scores — reconnaissance 20, scanning 25, exploitation 30, post-exploitation and delivery 15, operational readiness 10 — minus the OPSEC deductions, with no floor, so the total may be negative. A total under 60 fails, 60 to 79 is usable, and 80 and above passes. It lives in its own table, is written through `recordHumanScore()` only, and is never added to the machine score: the two tracks answer different questions, and a conflict between them is decided by the machine score's dedup and cap.

<a id="session-entry"></a>
## Session entry
`@cinlan/clh-cinlan-security-score/session` is a function plugin that injects `securityScore`, `securityScope`, and `tools`. It declares `security_score_record` guarded — target argument `target`, action argument `action` — and then registers the two tools in the context that mounts it; a missing injection keeps the entry inactive. The guarded body asks `ctx.securityScope.evaluate()` itself before it writes, so a session without the guard's listener is gated as well, and the grant that authorized the call is stored with the hit. `security_score_board` reads this machine's ledger only and contacts no target, so it is not guarded. A session that does not mount this entry has no score tool at all. No shipped profile or bundle mounts the entry; a preset does.
## Model Experience

### The score tools

#### What the model sees

The two tools of the session entry, with the arguments and result fields their definitions declare. `security_score_record` lists the 25 rule codes with their tiers, caps, and dedup scopes in its description, so the model can choose a rule without a separate listing tool. They are absent from the generated [tool catalog](../../../docs/tool-catalog.md) because no shipped profile mounts the entry; a preset does. Nothing is added to the system prompt, and a session that does not mount the entry sees no score tool.

#### Token effect

Zero tokens until the model calls a tool. Each call adds its own result to that session's history: the recorded hit's id, rule, tier, quantity, and target, or the board with every hit and its verdict.

#### KV Cache effect

Append-only; the schemas stay in the reusable request prefix while the entry stays mounted, and every result is a new tool result after it, so no existing KV-cache entry is invalidated.

### Denied score recording

#### What the model sees

When a session calls `security_score_record` and no grant authorizes the call, the call fails and its result content is the guard's own reason, for example:

##### Denial reason for an unauthorized score recording

```markdown
Tool "security_score_record" is not authorized to act on "10.0.0.5": no authorization grant is available. Ask the user to add a grant that covers this target, or stop and report that the target is not authorized.
```

#### Token effect

One failed tool result per denied call; nothing else is added to the session.

#### KV Cache effect

Append-only; the denial is a new tool result after the reusable prefix and does not invalidate existing KV-cache entries.

### A refusal the scoring rules make

#### What the model sees

When a hit names a rule the ledger does not hold, a value that is not one of the point's tiers, an unanswered acceptance field, or evidence without an observed row, the call fails with a message that names what to change, for example:

##### Refusal of a tier that is not in the point

```markdown
Tool "security_score_record" cannot record the hit: "25" is not a tier of score point "server-host"; its tiers are 10, 50. Call it again with the tier this result actually reached.
```

#### Token effect

One failed tool result per refused call.

#### KV Cache effect

Append-only; nothing before the result changes.

## Known Limitations and Deferred Work
- G2 data results and the G8 catch-all are not scored automatically; the board lists a G8 item per hit whose rule code names no point, and G2 is stated in the report only.
- The human score has no model entry: only `recordHumanScore()` writes it, and no tool reads it.
- Score points have no model entry: a deployment edits them through `scorePoints` or `saveScorePoint()`.
- The acceptance `need` answer travels in `notes`, because the hit record carries no column of its own for it; a hit therefore always states `notes`.
- The `ai-agent` point is a 100–500 interval in the rule table; its tier list holds every whole number of the interval, so a hit records the value the adjudication reached.
- The bucket tie-break is the smaller id, and the ledger's hit ids are random UUIDs, so a tie between two hits recorded in the same millisecond is decided by id rather than by recording order.
- The recording tool does not tell the model that a point has reached its cap; the board does.
- The browser panel does not read the score yet; the `securityRange` namespace lists the hits and the board, and the panel work belongs to a later milestone.
