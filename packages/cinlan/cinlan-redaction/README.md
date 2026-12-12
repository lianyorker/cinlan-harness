---
description: "Outbound request redaction: masks secrets and personal data in the text sent to model providers, restores the placeholders in model replies, and records each rewritten request in the Session log."
kind: "package-reference"
---
# @cinlan/clh-cinlan-redaction

English | [中文](README.zh.md)

## Summary
Use this package to keep secrets and personal data out of the text a model provider receives. While at least one finder is switched on, the Host service replaces each matching value in the system prompt, the conversation messages, and the tool definitions of a model request with a placeholder, and puts the values back into the model's reply text, reasoning, and tool-call arguments. The Session log, the interface, and local files keep the values as written. Redaction is off until a person switches a finder on in Settings.
## Table of Contents
- [Use this package](#use-this-package)
- [Request rewriting](#request-rewriting)
- [Records and files](#records-and-files)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
Mount the service through `@cinlan/clh-cinlan-redaction-bundle`, which the factory web profile template lists, or add a row that names `@cinlan/clh-cinlan-redaction` to a profile. The service injects the model runtime and needs no provider. A composition without the Settings service still rewrites requests; its `redaction` methods that read or write the settings form answer `redaction/service-unavailable`.
| Method | Returns | Purpose |
|---|---|---|
| `describe()` | `Promise<RedactionDescribe>` | Reads the settings in force, their revision and fingerprint, whether redaction is enabled, whether the placeholder key is stored, and the summaries of the last seven days |
| `update(changes, revision)` | `Promise<RedactionUpdateResult>` | Writes a list of field paths with their next values under optimistic concurrency, and answers the settings in force afterwards |
| `preview(text)` | `RedactionPreview` | Rewrites one text with the settings in force and returns the rewritten text and one entry per value, without recording a request |
| `listRequests(sessionId, limit?)` | `Promise<readonly RedactionRequestSummary[]>` | Lists the request records of one Session, newest first, without hit details; at most 500, and 50 when `limit` is omitted |
| `getRequest(sessionId, requestId)` | `Promise<RedactionRequestRecord>` | Reads one request record of one Session with its hit details |
A `RedactionSettingChange` is `{ path, value }`: `path` names one settings field, such as `["secrets"]`, `["kinds", "EMAIL"]`, or `["words", "0"]`, and a `null` value removes an array element. `update()` rejects an unknown field, an unusable rule, or a revision another write already moved past, and leaves the settings unchanged.
### Settings
The settings are the volatile fields of `Config`; the Settings page writes them into the plugin's profile entry, and every request reads the value in force then, so an edit holds for the next request without a restart.
| Field | Default | Meaning |
|---|---|---|
| `secrets` | `false` | Master switch for secrets: private keys, API keys, tokens, passwords, and mnemonic seed phrases |
| `personal` | `false` | Master switch for personal data |
| `kinds` | `EMAIL`, `PHONE`, `ID_CARD`, and `BANK_CARD` on; every other kind off | Per-kind switches below `personal` |
| `words` | `[]` | Keywords to redact |
| `wordsAnyCase` | `false` | Matches keywords regardless of letter case |
| `wordsWhole` | `false` | Matches keywords only as whole words |
| `rules` | `[]` | Custom rules, each `{ kind, prefix? , regex? }`: a literal prefix followed by a value run, or a regular expression |
| `allow` | `[]` | Values that always pass unchanged: a literal value, or a pattern written as `/…/` with an optional trailing `i` |
| `actions` | `{}` | Per-kind action; a kind absent here redacts |
The personal-data kinds below `personal` are `EMAIL`, `PHONE`, `ID_CARD`, `BANK_CARD`, `ssn`, `passport`, `iban`, `birthday`, `mac`, `serial`, `home`, `userhost`, `ip`, and `bucket`. Identity card, bank card, and IBAN values carry a check digit. The domain, host name, user name, and public address kinds are kept off by default because a penetration-testing request names hosts and paths on purpose.
### Actions
The action of a kind is `redact` (the default), `warn`, or `block`. `redact` replaces the value with a placeholder. `warn` sends the request as written and records the value. `block` refuses the request and records the value.
### Deployment knobs
`cacheEntries` is the number of texts whose mask result is kept in memory, defaulting to 2048. `restoreCapacity` is the number of values the restore table remembers before it drops the least recently used half, defaulting to 200000. `retentionDays` is the number of days a daily summary file is kept, defaulting to 14 and never less than the 7 days the Settings page covers. `excerptTotalChars` is the most Unicode code points of excerpts one request records, defaulting to 4000.

<a id="request-rewriting"></a>
## Request rewriting
The service registers one `llm/stream` listener while redaction is enabled. For a request that holds at least one value, the listener writes the request record to the Session log and hands a rewritten copy of the request to `next(replacement)`; the model runtime sends that copy under the call it prepared for the request it received, so the route, the exact model, and the retry policy are resolved once per request. Every other `llm/stream` listener and the Session log keep the request as written. A request without a value reaches `next()` unchanged.
A placeholder has the form `{{KIND_xxxxxxxx}}`, with eight characters derived from a key stored under the Harness home, so one value keeps its placeholder across requests and restarts. The rewritten copy changes the system prompt, the text and reasoning blocks of the conversation messages, the arguments of tool calls in the history, and the descriptions of tool definitions and of the tool history. Tool results, tool names, parameter schemas, images, and file references are sent as written.
The model's reply is restored while it streams: a placeholder in text, reasoning, or tool-call arguments becomes its value again, also when a placeholder is split across chunks. A placeholder whose value the restore table no longer holds stays as written.
### Failures
A failure refuses the request; the request is never sent as written while redaction is enabled.
| Code | When |
|---|---|
| `REDACTION_RULE_INVALID` | The rule set in force is not usable: a custom rule or an allow pattern does not compile, or a rule names neither a prefix nor a regular expression |
| `REDACTION_BLOCKED` | A value in the request belongs to a kind whose action is `block` |
| `REDACTION_RECORD_FAILED` | The request record could not enter the Session log |
| `REDACTION_FAILED` | The engine failed for another reason |
The refusal fails the model call, so the turn ends with the code above and the Session log keeps the request as written.

<a id="records-and-files"></a>
## Records and files
Each request that holds a value leaves one `plugin:cinlan-redaction/request` record in the Session log, whether the request was rewritten, sent unchanged under `warn`, or refused under `block`. The record holds no value text.
| Field | Meaning |
|---|---|
| `v` | Record layout version; a reader refuses other versions |
| `id` | Random identifier of the record within its Session |
| `time` | ISO 8601 time of the request |
| `turn`, `step` | Turn and step the request ran in; `null` when the Session log names none before it |
| `provider`, `model` | Route of the request |
| `purpose` | Declared purpose of an auxiliary request; absent for an ordinary conversation request |
| `fingerprint` | Fingerprint of the rule set in force |
| `values` | Number of distinct values |
| `replaced`, `warned`, `blocked` | Number of occurrences replaced, sent unchanged under `warn`, and refused under `block` |
| `tookMs` | Milliseconds spent scanning and rewriting the request |
| `hits` | One entry per distinct value and request field |
| `excerpts` | Excerpts of the rewritten request fields; absent in a record written before excerpts |
An entry of `hits` holds `kind`, `by` (`rule`, `word`, or `custom`), `placeholder`, `action`, `head` (the first character of the value followed by `*`, at most three characters), `len` (length in Unicode code points), `path` (the request field, such as `messages[3].content[0].text`), `count`, and `context` (at most 24 characters of the rewritten field before and after the first occurrence of the placeholder; absent in a record written before excerpts).

An entry of `excerpts` holds `path` and `text`. The text is cut from the rewritten field around its placeholders, holds at most 600 Unicode code points, and shows a value the `warn` action left in the field as its placeholder and a run that repeats part of a value as replacement characters. Like the rest of the record, it holds no value and no part of one.
Under `$CLH_HOME/redaction` the service keeps three kinds of file, none of which holds a value.
| File | Content |
|---|---|
| `placeholder-key` | The key the placeholders derive from |
| `daily/<YYYY-MM-DD>.json` | Requests, replaced occurrences, warned occurrences, and blocked occurrences of one local day, per kind and per hour |
| `rules/<fingerprint>.json` | The settings one fingerprint was computed from, stored once, so an old record can be read against the rules that produced it |

## Model Experience

### Rewritten request

#### What the model sees

While redaction is enabled, each value in the text of a request appears as a placeholder of its kind. The surrounding text, tool names, parameter schemas, and tool results stay as written. A placeholder carries no part of the value, so a task about the value itself cannot be answered; add such a value to `allow`.

##### A request with a key, an email address, and a phone number

```markdown
Use the key {{API_KEY_mzthirdq}} for {{EMAIL_bvqsa2db}} and record the note {{PHONE_a4rcgmrq}} with ping.
```


#### Token effect

Each replaced value becomes a placeholder of 13 characters plus the length of its kind name. A value longer than its placeholder shortens the request; a short value, such as a phone number, lengthens it.

#### KV Cache effect

A rule change alters the placeholders or the set of replaced values in the conversation history, so the provider KV cache of every following request of that Session is reused only up to the first changed message. A restored reply enters the Session log with its values, and the next request rewrites them again into the same placeholders.

## Known Limitations and Deferred Work
- Tool results, file contents, images, tool names, and tool parameter schemas are sent as written; a secret a tool returns reaches the provider.
- The rewritten copy is visible to the model runtime and the adapter only. A listener behind the redaction listener on `llm/stream` receives the request as written, which the `next(replacement)` form of that event defines.
- The Session log keeps every value as written; the package limits what a provider receives and does not encrypt or remove local data.
- Rule changes invalidate the provider KV cache of the following requests of a Session.
- The restore table forgets the least recently used half of its values when it is full; a forgotten placeholder stays in the output as written.
- The rule set can produce a false match; the domain, host name, user name, and public address kinds are off by default, and `allow` passes named values through.
- No interface for the settings, the preview, or the records ships with this package; `@cinlan/clh-client-ui-redaction` mounts the generated `./remote` contribution of this package and renders them.
- The settings page of a composition edits the volatile `Config` fields as a form; a rule is validated when a request or a preview uses it and when `update()` stores it.
