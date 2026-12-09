---
description: "The security POC knowledge base: the reusable records bound to a fingerprint, the three-layer read-only search, and the evidence-gated backfill."
---

# Security research POC knowledge base

English | [中文](security-poc-kb.zh.md)

## The library

[`clh-cinlan-security-poc-kb`](../../packages/cinlan/cinlan-security-poc-kb/README.md) owns `ctx.securityPocKb`: the reusable proof-of-concept records, the search over them, and the backfill that records how a record behaved. A record names the fingerprint it is bound to — the product, version, or banner it was written against — and may name no engagement, because a proof of concept can be reusable across engagements. The rows live in the `poc`, `poc_fts`, and `poc_use` tables of the [ledger](../../packages/cinlan/cinlan-security-store/README.md) `ctx.securityStore` holds; `poc_fts` is an FTS5 index over the title, body, and tags, maintained on every write. A runtime whose SQLite cannot create an FTS5 table fails the load with `SECURITY_POC_FTS_UNAVAILABLE` instead of falling back to a slower search.

## Three read-only layers

One search reads three layers and reports what each answered. The library is read first: the records bound to the fingerprint, then the records the query matches in full text, then the most recently updated records when the call carries no query. The deployment's playbook files follow, and this machine's nuclei templates come last; both are matched by the same terms as text. Every hit names its layer and where it came from, and every library hit carries how often it worked, exactly as the ledger counts it — no record is ever disabled or demoted automatically. A layer that cannot be read is named in `skipped` and a layer a bound cut is named in `truncated`; neither stops the others. No layer contacts a target, and no template is ever run: `security_exec` remains the only execution entry.

## Session entry

Its [session entry](../../packages/cinlan/cinlan-security-poc-kb/README.md#session-entry) injects `securityPocKb`, `securityScope`, and `tools`, declares `security_poc_record` and `security_poc_backfill` guarded — target argument `target`, action argument `action` — and registers those two tools and `security_poc_search`; the guarded bodies ask the authorization guard themselves before they write. The search reads this machine only, so it is not guarded. No shipped profile or bundle mounts the entry; a preset does.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
