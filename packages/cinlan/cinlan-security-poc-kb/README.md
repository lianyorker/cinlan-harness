---
description: "Security POC knowledge base: the reusable proof-of-concept records bound to a fingerprint, the three-layer read-only search over the ledger, the playbook corpus, and the nuclei templates, and the evidence-gated backfill."
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-poc-kb

English | [中文](README.zh.md)

## Summary
Use this package to reuse what already worked. The Host service owns the proof-of-concept records an engagement stored, searches them together with the deployment's playbook files and this machine's nuclei templates, and records how each record actually behaved. All three layers are read only and no template is ever run; the session entry offers the model `security_poc_record` and `security_poc_backfill`, which are guarded, and `security_poc_search`, which reads this machine only.
## Table of Contents
- [Use this package](#use-this-package)
- [The three layers](#the-three-layers)
- [The fingerprint binding](#the-fingerprint-binding)
- [Redaction before the write](#redaction-before-the-write)
- [The backfill](#the-backfill)
- [Session entry](#session-entry)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
Mount the Host service beside `@cinlan/clh-cinlan-security-store` and `@cinlan/clh-cinlan-security-scope`, and mount `@cinlan/clh-cinlan-security-poc-kb/session` only in the context whose calls it should offer — an Agent's setup context or a preset row. The service registers no tool and no `tools/pre-execute` listener of its own.
| Method | Returns | Purpose |
|---|---|---|
| `recordPoc({ target, engagementId?, title, body, kind, fingerprint, tags?, source?, grantId? })` | `PocRecord` | Stores one record and indexes it for full-text search |
| `search({ fingerprint?, query?, kind?, limit? })` | `PocSearchResult` | The three-layer search: the hits, the layers that could not be read, and the layers a bound cut |
| `backfill({ pocId, engagementId, target, outcome, evIds, notes?, grantId? })` | `PocUseResult` | Appends one use row and moves the record's counters |
| `invalidateCorpus()` | `void` | Drops the cached corpus index, so the next search reads the files again |

Every method validates its own arguments in the operation that writes: `target` must be a bare host, `title`, `body`, and `fingerprint` must be non-empty, the kind must be one the ledger stores, and the search `limit` must not ask for more than `maxResults`. The ledger then refuses a body larger than its own `maxBodyBytes`, a record naming an engagement it does not hold, and a use whose evidence holds no `observed`, active row of the same engagement.
### Deployment knobs
`playbookPaths` lists the playbook files or directories to index and `nucleiTemplatesPath` the nuclei template directory or file; every path must be absolute, and an empty or absent corpus is a layer that reports itself as skipped rather than an error. `maxPlaybookFiles` is the most files one scan reads and the most directories it enters, defaulting to 2000, and `maxCorpusFileBytes` the most bytes it reads from one file, defaulting to 1048576; a scan that hits either bound says so in `truncated`. `maxResults` is the most hits one search returns and the most each layer may contribute, defaulting to 50, and `corpusTtlMs` the milliseconds a corpus index is reused, defaulting to 600000. `fts5` is `probe` by default; `unavailable` fails the load with `SECURITY_POC_FTS_UNAVAILABLE`, which is how the refusal path is proved on a runtime whose driver does carry FTS5.

<a id="the-three-layers"></a>
## The three layers
A search reads the layers in a fixed order and lists the hits in that order: library fingerprint hits, library full-text hits, then the playbook corpus, then the nuclei index. A record is listed once, by the strongest way it matched. A layer that produces no index at all is named in `skipped` with the reason; a layer that was read but cut by a bound, or whose files could not all be read, is named in `truncated`. Neither stops the other layers.
### The library
The library is the ledger's `poc` table with its FTS5 index. A call that carries a fingerprint lists the records bound to it exactly; a call that carries a query runs it through FTS5 over title, body, and tags, each term matched as a prefix; a call that carries neither lists the most recently updated records. Every library hit carries `reliability`: how often the record worked, how often it failed, and when it was last used — exactly as the ledger counts it.
### The playbook corpus
The playbook corpus indexes the `.md`, `.yml`, and `.yaml` files of `playbookPaths`: the file's title (its first Markdown heading, its first top-level `name`, or its own name) and its text. A hit reports the file's path, its title, and the passage around the first match. The scan opens every file for reading only, follows no symbolic link, proves that every directory it enters resolves inside the root it was pointed at, and stops at its bounds, so it can neither write to the corpus nor leave it.
### The nuclei index
The nuclei index reads the `.yaml` files of `nucleiTemplatesPath` and keeps four header fields: `id`, `info.name`, `info.severity`, and `info.tags`. A hit reports the template's id, its name, its severity, its tags, and its path. A file whose header declares no id or no name is left out of the index, because a template with no id cannot be reported. The reader parses text only; nothing here evaluates a template, and nothing here runs one.

<a id="the-fingerprint-binding"></a>
## The fingerprint binding
The fingerprint is the key a record is bound to: the product, version, or banner the record was written against. It is a non-empty text of bounded length, matched exactly, and it is what makes a library hit trustworthy — a record bound to the fingerprint of the target in front of you is a record written against that target, not a record that merely shares a word with it. The corpus layers have no binding, so a fingerprint is matched there as text.

<a id="redaction-before-the-write"></a>
## Redaction before the write
Every free-text field of a record is redacted in the operation that writes, through the redaction the evidence ledger publishes (`@cinlan/clh-cinlan-security-evidence/redact`): the title, the body, every tag, and the source. Hosts, ports, account names, tokens, and hashes become the placeholders the engagement discipline fixes — `{target_ip}`, `{target_domain}`, `{port}`, `{username}`, `{password}`, `{token}`, `{api_key}`, and `{hash}` — and a value that still looks like a credential after redaction is stored whole as `{redacted}` and logged. `redactPatterns` adds the deployment's own rules; the built-in rules always run and cannot be switched off.

The fingerprint is the one field stored exactly as written, because a search matches it exactly. A fingerprint that still looks like a credential after redaction is refused instead of being stored.

A stored record therefore carries placeholders, not values. Replace `{target_ip}`, `{target_domain}`, `{port}`, `{username}`, `{password}`, and `{token}` with the real values of the target when the record is used, and never expect the stored text to still carry them.

<a id="the-backfill"></a>
## The backfill
A backfill records one use of one record in one engagement: an append-only `poc_use` row, and the counters of the record. The evidence rule is the score ledger's own: every `evIds` entry must be an evidence row of the use's own engagement, and at least one of them must be `observed` and still active, so a use without evidence is never stored. A `worked` use adds one to the worked count, a `failed` use one to the failed count, and a `partial` use moves neither; every use moves the last-used instant. The counts are exposed as they are and nothing is disabled or demoted automatically: a record that failed three times is still returned, with its counts, so the model can weigh it.

<a id="session-entry"></a>
## Session entry
`@cinlan/clh-cinlan-security-poc-kb/session` is a function plugin that injects `securityPocKb`, `securityScope`, and `tools`. It declares `security_poc_record` and `security_poc_backfill` guarded — target argument `target`, action argument `action` — and then registers the three tools in the context that mounts it; a missing injection keeps the entry inactive. The guarded bodies ask `ctx.securityScope.evaluate()` themselves before they write, so a session without the guard's listener is gated as well, and the grant that authorized a backfill is stored with the use. `security_poc_search` reads this machine only and contacts no target, so it is not guarded. A session that does not mount this entry has no POC tool at all. No shipped profile or bundle mounts the entry; a preset does.
## Model Experience

### The POC tools

#### What the model sees

The three tools of the session entry, with the arguments and result fields their definitions declare. They are absent from the generated [tool catalog](../../../docs/tool-catalog.md) because no shipped profile mounts the entry; a preset does. Nothing is added to the system prompt, and a session that does not mount the entry sees no POC tool.

#### Token effect

Zero tokens until the model calls a tool. Each call adds its own result to that session's history: the stored record's id, kind, title, and fingerprint; the search's hits with their layer, origin, and reliability; or the recorded use with the counters it moved.

#### KV Cache effect

Append-only; the schemas stay in the reusable request prefix while the entry stays mounted, and every result is a new tool result after it, so no existing KV-cache entry is invalidated.

### Denied POC recording

#### What the model sees

When a session calls `security_poc_record` or `security_poc_backfill` and no grant authorizes the call, the call fails and its result content is the guard's own reason, for example:

##### Denial reason for an unauthorized POC recording

```markdown
Tool "security_poc_record" is not authorized to act on "10.0.0.5": no authorization grant is available. Ask the user to add a grant that covers this target, or stop and report that the target is not authorized.
```

#### Token effect

One failed tool result per denied call; nothing else is added to the session.

#### KV Cache effect

Append-only; the denial is a new tool result after the reusable prefix and does not invalidate existing KV-cache entries.

### A refusal the evidence gate makes

#### What the model sees

When a backfill cites evidence that is unverified, contradicted, or belongs to another engagement, the call fails with a message that names what to change, for example:

##### Refusal of a use without observed evidence

```markdown
A POC use needs at least one "observed" evidence that is still active; the evidence you cited is unverified or was contradicted. Check the result yourself, verify the claim with security_evidence_verify, and cite the observed evidence the verification added.
```

#### Token effect

One failed tool result per refused call.

#### KV Cache effect

Append-only; nothing before the result changes.

## Known Limitations and Deferred Work
- All three layers are read only. The package spawns no process and runs no template, script, or command; `security_exec` remains the only execution entry, and a nuclei template the search reports is text this package read, never a request it sent.
- The corpus directories are read only and are never left: the scan follows no symbolic link, proves that every directory it enters resolves inside the root it was pointed at, and bounds the files, the directories, and the bytes it reads. A corpus that needs a file outside its configured directory must configure that directory itself.
- The library search depends on FTS5. A runtime whose SQLite cannot create an FTS5 table fails the load with `SECURITY_POC_FTS_UNAVAILABLE`; there is no slower fallback, because a substring search would answer a different question than the index does.
- A backfill moves counters and nothing else: no record is disabled, demoted, or hidden by a failure count, so a record that always failed is still returned with its counts.
- The corpus layers match the query and the fingerprint as text terms; they have no fingerprint binding and no relevance ranking beyond the file order the scan produced.
- The nuclei reader keeps four header fields and is not a general YAML parser; a template whose header it cannot read is left out of the index instead of being guessed at, so the index can miss a template whose header is written in a form the reader does not recognize. A miss costs recall, never safety, because nothing here runs a template.
- A fingerprint the redactor would rewrite but does not withhold is stored as written, so a fingerprint must carry no host, account, or credential; only a fingerprint that still looks like a credential after redaction is refused.
- A record carries no grant column and no target column: the grant that authorized the storing call is logged, and the host the record applies to authorizes the call without being stored.
- The browser panel does not read the POC library yet; the `securityRange` namespace lists the records, and the panel work belongs to a later milestone.
