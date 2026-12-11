---
description: "Host side of the security-research settings page: the securityAdmin Remote namespace over the grant store, the execution backends, the egress policy, the toolchain, and the score points and human score."
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-admin

English | [中文](README.zh.md)

## Summary
Use this package to read and write the security-research settings from a browser. The service is the Host owner of the `securityAdmin` Remote namespace: it forwards every call to the service that owns the data — the grant store, the execution backends, the egress policy, the toolchain, and the score points and human score — and it registers no tool, prompt section, or session entry, so none of it is model-visible.
## Table of Contents
- [Use this package](#use-this-package)
- [Grants](#grants)
- [Execution facts](#execution-facts)
- [Score points and human score](#score-points-and-human-score)
- [Session preset](#session-preset)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
Mount the package beside `@cinlan/clh-cinlan-security-scope`, the only service it injects, and beside any composition that serves browser Remotes. Every other service is read with `ctx.get()` at call time, so a composition that mounts the grant store alone still loads this service and answers `security-admin/service-unavailable` for the methods whose owner is absent. The browser half calls `remote.securityAdmin.listGrants()`, `saveGrant(grant)`, `removeGrant(id)`, `listBackends()`, `describeBackendConfig()`, `describeEgress()`, `describeEgressConfig()`, `verifyEgress(backendId?)`, `invalidateEgress(backendId?)`, `describeToolkit()`, `describeToolkitConfig()`, `preflight(backendId?, options?)`, `invalidateToolkit()`, `listScorePoints()`, `saveScorePoint(point)`, `getHumanScore(engagementId)`, `recordHumanScore(engagementId, input)`, and `describeSessionPreset(sessionId)`.
| Method | Returns | Purpose |
|---|---|---|
| `listGrants()` | `GrantListingView` | The validated grant records, every file the store skipped with its reason, and the authorization mode in force |
| `saveGrant(grant)` | `void` | Validates, writes, and reads back one grant record |
| `removeGrant(id)` | `void` | Removes one grant record |
| `listBackends()` | `readonly BackendView[]` | Every declared backend with its resolved connection facts |
| `describeBackendConfig()` | `BackendConfigView` | The concurrency, run-budget, output, and tunnel limits the registry applies to every run |
| `describeEgress()` | `readonly EgressVerification[]` | The cached egress record of every backend, without probing |
| `describeEgressConfig()` | `EgressConfigView` | The declared egress probe endpoints, the probe program, the DNS probe, and the verification lifetime |
| `verifyEgress(backendId?)` | `readonly EgressVerification[]` | Verifies one backend or every backend and answers the records |
| `invalidateEgress(backendId?)` | `void` | Drops the cached egress verification of one backend, or of every declared backend |
| `describeToolkit()` | `readonly ToolkitView[]` | The cached toolchain findings of every backend, without probing |
| `describeToolkitConfig()` | `ToolkitConfigView` | The declared tools, the action classes they serve, and the probe limits |
| `preflight(backendId?, options?)` | `readonly PreflightReport[]` | Reports the readiness of one backend or every backend; `force` probes the toolchain and verifies egress again |
| `invalidateToolkit()` | `void` | Drops the cached toolchain findings of every backend |
| `listScorePoints()` | `readonly ScoreRule[]` | The score points this deployment runs with |
| `saveScorePoint(point)` | `ScoreRule` | Saves one score-point definition |
| `getHumanScore(engagementId)` | `HumanScoreView \| null` | The operator's human score, or null when none was recorded |
| `recordHumanScore(engagementId, input)` | `HumanScoreView` | Records the operator's human score |
| `describeSessionPreset(sessionId)` | `SessionPresetView` | The preset a session's stored log records, the preset its creation header records, and its recent selections |

A refusal of the owning service becomes one of the namespace's own Remote errors: `security-admin/service-unavailable` names the service a composition does not mount, `security-admin/invalid-request` carries the reason of an unusable request, `security-admin/grant-missing` names a grant the store does not hold, `security-admin/unknown-backend` names a backend the registry does not declare, and `security-admin/failed` carries the reason of every other failure.
### Deployment knobs
`maxPresetSelections` is the package's `Config`: the maximum number of preset selections one `describeSessionPreset()` answer carries, defaulting to 16. A session with more selections answers the most recent ones, oldest first.

<a id="grants"></a>
## Grants
`listGrants()` returns the read the authorization guard performs and the authorization mode the grant store runs with: the validated records, newest file first, every file the store left out with the reason it carries no grant, and `authorization`, which is `open` or `strict`. Under `open` a grant only marks a scope and stops no call; under `strict` a call no valid grant covers is denied. `saveGrant(grant)` and `removeGrant(id)` are the repository's only write path to `$CLH_HOME/security/grants`; the guard validates every record with its own rule before the directory is touched, writes it atomically, and reads its directory back. A removed grant stops authorizing at the next call, because every evaluation reads the directory again.

<a id="execution-facts"></a>
## Execution facts
`listBackends()` reads every declared backend through the backend registry, with its connection facts resolved against the OpenSSH configuration. `describeEgress()` and `describeToolkit()` answer what the egress and toolchain services already hold, without probing: a backend that was never verified or probed answers its `unknown` record or no findings. `verifyEgress(backendId?)` and `preflight(backendId?)` run the probes those services own and answer the records they produce; naming no backend covers every declared one, in registration order. `invalidateToolkit()` drops the cached findings of every declared backend, so the next decision probes again. `invalidateEgress(backendId?)` drops the cached egress verification of one backend and of every pool entry it declares, or of every declared backend, so the next decision verifies again; `preflight(backendId?, { force: true })` probes the toolchain and verifies egress again although fresh findings and a fresh record are cached.
`describeToolkitConfig()`, `describeEgressConfig()`, and `describeBackendConfig()` answer what the toolchain, egress, and backend services declare: the tools with the action classes they serve and whether a version command and tunnel proxy arguments are declared, the egress probe endpoints with the probe program and the DNS probe, and the registry's concurrency, run-budget, output, and tunnel limits. They carry no probe command and probe nothing, so they answer the same before and after a verification. None of these methods changes a configuration value: the backends, the egress endpoints, and the declared tools are composition facts, edited in `cordis.yml`.

<a id="score-points-and-human-score"></a>
## Score points and human score
`listScorePoints()` and `saveScorePoint(point)` read and write the score points the score service runs with; a field the save omits keeps the value the ledger holds. `getHumanScore(engagementId)` and `recordHumanScore(engagementId, input)` read and write the operator's human score, which stays apart from the machine score and is reachable from no model tool. `getHumanScore()` answers `null` when the engagement has no recorded score.

<a id="session-preset"></a>
## Session preset
`describeSessionPreset(sessionId)` reads one session's stored log through the official session-persistence channel, in bounded pages, and answers the preset of its last `agent-preset/selected` event — or the creation header's preset when the session never selected one — the creation header's own preset, and the most recent selections in sequence order. A session created under one preset that later selected another therefore still reports the preset it was created with. A session the store does not hold is `security-admin/unknown-session`; a session that is live without a stored log is `security-admin/failed`, because no channel reads an unstored log. The method only reads: nothing in this package switches a session's preset, and no model tool reaches it.

## Model Experience

None, as this package answers browser calls over the `securityAdmin` Remote namespace and touches no prompt, message, schema, stream, or tool result.

#### KV Cache effect

None; the package never assembles or sends provider requests.
## Known Limitations and Deferred Work
- The service holds no rule of its own: a grant, a score point, or a human score is accepted or refused by the service that owns it, and this package only maps the refusal to a Remote error.
- A composition that mounts no `securityScope` cannot load this service, and the grant methods have no fallback owner.
- `describeEgress()`, `verifyEgress()`, `invalidateEgress()`, `describeToolkit()`, `preflight()`, and `invalidateToolkit()` need the backend registry to know which backends exist, so they answer `security-admin/service-unavailable` for `securityBackend` when it is absent; the three declared-configuration reads need only the service whose declaration they answer.
- `describeBackendConfig()` answers the registry-wide limits; a backend's own limit rides in its `BackendView.concurrency`, which is `null` when its declaration states none and `maxConcurrentPerBackend` applies.
- A call that names no backend covers every declared backend in sequence, so a composition with several remote backends spends one probe or preflight per backend before it answers.
- No browser half ships with this package; the settings page that calls this namespace is a later change.
- `describeSessionPreset()` reads the stored log only, so a session whose events are not stored cannot be read; the preset a composition applies by default when a log names none is not in the log, and such a session answers the empty text.
