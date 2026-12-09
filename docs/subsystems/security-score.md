---
description: "The security machine score: the 25 score points as data, the dedup and cap engine, the hits recorded against observed evidence, the board, and the operator's human score."
---

# Security research score

English | [中文](security-score.zh.md)

## Machine score

[`clh-cinlan-security-score`](../../packages/cinlan/cinlan-security-score/README.md) owns `ctx.securityScore`: the score points, the score hits, and the board that decides which hits count. The 25 factory points are data, seeded into the `score_point` table of the [ledger](../../packages/cinlan/cinlan-security-store/README.md) `ctx.securityStore` holds and never overwritten once a row exists; a deployment overrides, disables, or adds points through `scorePoints` or `saveScorePoint()`, and no model tool edits them. A hit names its score point, the tier it reached, the host it is about, and the evidence that proves it, and is recorded only when at least one cited evidence row is `observed` and active in the same engagement and the hit answers the point's acceptance wording.

One pure engine decides every total: it sets aside the hits that never count, keeps the best hit of each (score point, scope key) bucket, and caps each point in descending order. A hit that cannot be told apart from another one is not deduplicated, so an unrecognizable service or system never costs a real result. The tier is charged once per unit, a large data scale doubles it, and an IPv6 result triples it without lifting the cap.

Its [session entry](../../packages/cinlan/cinlan-security-score/README.md#session-entry) injects `securityScore`, `securityScope`, and `tools`, declares `security_score_record` guarded — target argument `target`, action argument `action` — and registers `security_score_record` and `security_score_board`; the guarded tool body asks the authorization guard itself before it writes. No shipped profile or bundle mounts the entry; a preset does.

## Human score

The human score is the operator's judgement of one task's quality: five stage scores minus the OPSEC deductions, with no floor, graded on its own scale. It lives in its own table, is written through `recordHumanScore()` only, and is never added to the machine score; the board never carries it, and the [report](../../packages/cinlan/cinlan-security-ledger/README.md) prints the two side by side and says so. G2 data results and the G8 catch-all are not scored automatically and are left to a human.

The wire types are documented with the Remote calls and the score tools in the package README: the score point, the score hit, the board, and the human score.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
