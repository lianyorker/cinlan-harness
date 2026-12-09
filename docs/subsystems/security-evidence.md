---
description: "The security evidence ledger: content-addressed evidence, the residual unknowns of an engagement, and the redaction every ledger write passes through."
---

# Security research evidence

English | [中文](security-evidence.zh.md)

## Evidence ledger

[`clh-cinlan-security-evidence`](../../packages/cinlan/cinlan-security-evidence/README.md) owns `ctx.securityEvidence`: the evidence rows and the residual unknowns of the [ledger](../../packages/cinlan/cinlan-security-store/README.md) `ctx.securityStore` holds. An evidence row is content-addressed, so recording the same evidence again returns the row the ledger already holds, and every read recomputes the digest and reports a row whose content no longer hashes to its id instead of returning it. `observed` evidence needs a verified result and a `subagent-report` can never be `observed`; a verification confirms a claim to observed by adding the observed row beside it, or marks a row contradicted, and writes one audit row either way. A residual unknown is a question the engagement has not answered with evidence yet; its id hashes the whitespace-normalized question with its domain, and a question that was resolved or withdrawn cannot be reopened.

Its [session entry](../../packages/cinlan/cinlan-security-evidence/README.md#session-entry) injects `securityEvidence`, `securityScope`, and `tools`, declares `security_evidence_record` and `security_evidence_verify` guarded — target argument `target`, action argument `action` — and registers `security_evidence_record`, `security_evidence_verify`, `security_residual_record`, `security_residual_update`, and `security_evidence_query`; the two guarded tool bodies ask the authorization guard themselves before they write. No shipped profile or bundle mounts the entry; a preset does.

## Redaction

Every free-text field passes through one pure function in the operation that writes, before the ledger stores it: addresses, domain names, ports, account names, tokens, API keys, and password hashes become fixed placeholders, the deployment rules in `redactPatterns` run after the built-in ones, and a value that still looks like a credential is withheld whole and stored as `{redacted}`. The `target` column stays in clear because it is the ledger's subject. The ledger file `$CLH_HOME/security/ledger.db` must never be committed to a repository or placed on a synchronized drive.

The wire types are documented with the Remote calls and the evidence tools in the package READMEs: the evidence and verification records, the residual unknown, and the ledger page.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
