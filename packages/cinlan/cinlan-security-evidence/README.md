---
description: "Security evidence ledger: the content-addressed evidence and residual unknowns of the local ledger, redaction before every write, and the five evidence tools of its session entry."
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-evidence

English | [中文](README.zh.md)

## Summary
Use this package to keep what an engagement actually proved. The Host service owns the evidence rows and the residual unknowns of the ledger and redacts every free-text field before it is stored; the session entry offers the model five tools: `security_evidence_record` and `security_evidence_verify`, which are guarded, and `security_residual_record`, `security_residual_update`, and `security_evidence_query`, which write to or read this machine's ledger only.
## Table of Contents
- [Use this package](#use-this-package)
- [Evidence](#evidence)
- [Residual unknowns](#residual-unknowns)
- [Redaction](#redaction)
- [Session entry](#session-entry)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
Mount the Host service beside `@cinlan/clh-cinlan-security-store` and `@cinlan/clh-cinlan-security-scope`, and mount `@cinlan/clh-cinlan-security-evidence/session` only in the context whose calls it should offer — an Agent's setup context or a preset row. The service registers no tool and no `tools/pre-execute` listener of its own.
| Method | Returns | Purpose |
|---|---|---|
| `recordEvidence({ engagementId, target, operation, parameters, result, confidence, source, …, grantId? })` | `EvidenceWriteResult` | Redacts the text and records one evidence row, or returns the row the ledger already holds |
| `verifyEvidence({ evidenceId, target, verdict, verifiedResult, grantId? })` | `EvidenceVerificationResult` | Confirms a claim to observed, or marks a row contradicted, and writes one audit row |
| `recordResidualUnknown({ engagementId, question, domain, … })` | `ResidualUnknownWriteResult` | Records one open question, or returns the question the ledger already holds |
| `updateResidualUnknown({ unkId, status, recommendedProbe? })` | `ResidualUnknownRecord` | Moves one question to another state |
| `query({ engagementId, kind, status?, limit?, cursor? })` | `LedgerPage<EvidenceRecord> \| LedgerPage<ResidualUnknownRecord>` | Answers one bounded page of either listing |

Every method validates its own arguments in the operation that writes: the target must be a bare host, the operation, parameters, and result must not be empty, every supporting id must be non-empty, and the question and its domain must not be empty. A field larger than `maxFieldBytes` or a supporting list longer than `maxSupportingEvIds` is refused with `SECURITY_EVIDENCE_TOO_LARGE`. The engagement must already exist.
### Deployment knobs
`maxFieldBytes` is the largest one text field may be, in bytes, defaulting to 65536. `maxSupportingEvIds` is the largest supporting-id list one record may name, defaulting to 50. `redactPatterns` is a list of `{ pattern, placeholder }` rules the deployment adds to the built-in ones; an expression that does not compile or an empty placeholder fails the load with `SECURITY_EVIDENCE_REDACT_RULE_INVALID`.

<a id="evidence"></a>
## Evidence
An evidence row is content-addressed: its id is `ev_` plus the SHA-256 digest of the canonical form of its operation, parameters, result, confidence, authority, limitations, and sorted supporting ids, so recording the same evidence again returns the row the ledger already holds and adds nothing. Every read recomputes the digest and reports `SECURITY_STORE_EVIDENCE_INTEGRITY` instead of returning a row whose content no longer hashes to its id. The id does not cover the engagement or the target; recording content another engagement or target already holds under the same id is refused with `SECURITY_STORE_EVIDENCE_CONFLICT`, so the operation or its parameters must name the target.

Two invariants hold at every write: `observed` evidence needs a verified result, and evidence from a `subagent-report` can never be `observed`. A claim is upgraded by `security_evidence_verify` with verdict `confirm`: the claim keeps its own content and id and gets its verified result recorded, the observed evidence the verified result hashes to is added beside it with the claim in its supporting ids, and one audit row is written. Verdict `contradict` marks the row `contradicted` and writes the same audit row. Only a `claimed` or `inferred` row that is still active can be confirmed; an `observed` row, an already confirmed claim, and a contradicted row are refused.

<a id="residual-unknowns"></a>
## Residual unknowns
A residual unknown is a question the engagement has not answered with evidence yet. Its id hashes the whitespace-normalized question with its domain, so the same question written with different spacing is one row. The six states are `open`, `investigating`, `blocked`, `contradicted`, `resolved`, and `withdrawn`; a question that was `resolved` or `withdrawn` cannot be reopened and fails with `SECURITY_STORE_RESIDUAL_INVALID`.

<a id="redaction"></a>
## Redaction
Every free-text field — operation, parameters, result, authority, limitations, verified result, question, domain, required authority, and recommended probe — passes through one pure function before it is stored. Addresses become `{target_ip}`, domain names `{target_domain}`, ports `{port}`, account names `{username}`, the password of a `user:password@host` pair `{password}`, bearer tokens `{token}`, API keys `{api_key}`, and password hashes `{hash}`. The deployment rules run after the built-in ones. A value that still looks like a credential afterwards — a private key block, a secret written as a key-value pair, a bearer or basic credential the token rules did not replace, a long hex or base64 run next to a credential word, or a JSON web token — is withheld whole: the field is stored as `{redacted}` and the Host log records which field was withheld. The `target` column stays in clear because it is the ledger's subject.

The ledger file `$CLH_HOME/security/ledger.db` must never be committed to a repository or placed on a synchronized drive: it holds target names in clear, and the redaction covers the evidence text, not the file's location or its backups.

<a id="session-entry"></a>
## Session entry
`@cinlan/clh-cinlan-security-evidence/session` is a function plugin that injects `securityEvidence`, `securityScope`, and `tools`. It declares `security_evidence_record` and `security_evidence_verify` guarded — target argument `target`, action argument `action` — and then registers the five tools in the context that mounts it; a missing injection keeps the entry inactive. A guarded body asks `ctx.securityScope.evaluate()` itself before it writes, so a session without the guard's listener is gated as well, and the grant that authorized the call is stored with the row. The other three tools write to or read this machine's ledger only and contact no target, so they are not guarded. A session that does not mount this entry has no evidence tool at all. No shipped profile or bundle mounts the entry; a preset does.
## Model Experience

### The evidence tools

#### What the model sees

The five tools of the session entry, with the arguments and result fields their definitions declare. They are absent from the generated [tool catalog](../../../docs/tool-catalog.md) because no shipped profile mounts the entry; a preset does. Nothing is added to the system prompt, and a session that does not mount the entry sees no evidence tool.

#### Token effect

Zero tokens until the model calls a tool. Each call adds its own result to that session's history: the recorded evidence's id, target, confidence, source, and state, or the page of rows a query returned.

#### KV Cache effect

Append-only; the schemas stay in the reusable request prefix while the entry stays mounted, and every result is a new tool result after it, so no existing KV-cache entry is invalidated.

### Denied evidence recording

#### What the model sees

When a session calls `security_evidence_record` and no grant authorizes the call, the call fails and its result content is the guard's own reason, for example:

##### Denial reason for an unauthorized evidence recording

```markdown
Tool "security_evidence_record" is not authorized to act on "10.0.0.5": no authorization grant is available. Ask the user to add a grant that covers this target, or stop and report that the target is not authorized.
```

#### Token effect

One failed tool result per denied call; nothing else is added to the session.

#### KV Cache effect

Append-only; the denial is a new tool result after the reusable prefix and does not invalidate existing KV-cache entries.

### A withheld value

#### What the model sees

When a recorded text still looks like a credential after redaction, the ledger stores `{redacted}` in its place and the call still succeeds; the model learns that the value was dropped when it reads the row back.

#### Token effect

Nothing beyond the call's own result.

#### KV Cache effect

Append-only; nothing before the result changes.

## Known Limitations and Deferred Work
- Only text evidence exists: screenshots and file evidence are not stored, and no `mat2` or `exiftool` cleaning of deliverables runs here.
- The redactor replaces every dotted name that starts a token, so a file name such as `shell.jsp` written without a path is stored as `{target_domain}`; a path segment keeps its extension.
- A text that merely mentions a credential word, such as `password: unknown`, is withheld whole; the redaction prefers losing a value over storing a credential.
- A confirmed claim keeps its `claimed` or `inferred` confidence: its content hash would change if the row were rewritten, so the observed evidence is a row of its own and the claim row carries the verified result.
- The browser panel does not read the evidence or the residual unknowns yet; the `securityRange` namespace lists them, and the panel work belongs to a later milestone.
