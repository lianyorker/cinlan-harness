---
description: "Browser surfaces for security research settings: the Security research settings page with its six cards, the read-only Orchestration settings page, the Session panel section with its preset-fallback alert, and the Environment row, over the securityAdmin Remote namespace."
kind: "package-reference"
---
# @cinlan/clh-client-ui-security-admin

English | [中文](README.zh.md)

## Summary
Use this package to add the security-research settings surfaces to a Cordis profile. The browser half mounts the generated `securityAdmin` Remote contribution, registers the Security research settings page with its six cards, registers the read-only Orchestration settings page, registers the Session panel's security-research section, and registers the Environment row of a security-research Session.

## Table of Contents
- [Use this package](#use-this-package)
- [Settings page](#settings-page)
- [Orchestration page](#orchestration-page)
- [Session panel section](#session-panel-section)
- [Environment row](#environment-row)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
Mount the package beside `@cinlan/clh-cinlan-security-admin`, whose Host service answers the namespace this entry mounts, beside `@cinlan/clh-client-ui-workspace`, whose navigation starts a Session, and beside `@cinlan/clh-client-ui-session`, whose adapter reports the main view's Session. The entry injects `remote`, mounts `securityAdmin`, and then registers its surfaces; a profile without the Host row has no namespace to mount and the row fails at load. The `securityRange` and `agentPresets` namespaces belong to the packages that mount them: this entry reads the mounted namespace service and never mounts a second copy, so a composition without the main panel or without the preset surfaces still loads and shows that those reads are unavailable.

<a id="settings-page"></a>
## Settings page
The page is one `settings.section` entry, id `security-research`, at order 5: after General settings (0) and before Models (10), so the official sections keep their relative order. It renders six cards in a fixed order, each in its own card box. Each card is registered inside the Remote access gate of the endpoint that fills it, so a card the current Peer may not call stays on the page and shows that the session may not read it; the page itself never disappears.

| Card | Reads | Writes |
|---|---|---|
| Authorization scope | `listGrants`, including every skipped file and its reason | `saveGrant`, `removeGrant` |
| Execution hosts and egress | `listBackends`, `describeEgress` | none; `verifyEgress` re-runs the probes |
| Configuration checkup | `preflight`, `listBackends`, `listGrants`, `describeEgress`, `describeToolkitConfig`, `describeEgressConfig`, `describeBackendConfig` | none; `preflight` with `force` probes the toolchain and verifies egress again, and `invalidateEgress` followed by `verifyEgress` verifies egress again |
| Toolkit | `describeToolkit` | none |
| Score | `listScorePoints`, `getHumanScore`, `listEngagements` | `saveScorePoint`, `recordHumanScore` |
| Knowledge base | `listPocs` | none |

The authorization-scope card is the only place a grant is written. Its dialog caps its height and scrolls its own body, so the save and cancel actions stay in view; a refusal shows the owning service's own `detail` under a localized prefix, above the actions, and editing a field takes the refusal away. Before a save the card judges the fields the browser can judge — the id's characters, a name, at least one target line, at least one action, and a window that is either empty or holds two readable instants in order — and names each field that is not in order; the owning service still validates the whole record, including its size, its backend names, and its advanced fields. Every targets line is read as a host before it is submitted: a pasted URL or a `host:port` pair loses its scheme, credentials, port, and path, a `*.` prefix is kept exactly as typed and never widened to its apex, a line that names no host is submitted unchanged for the service to refuse, and the form says what each line will be submitted as. Both time fields may be left empty, which is a record that stays valid until it is removed; the dialog then shows a long-lived badge, a warning, and a one-click thirty-day fill, and a half-filled window is refused. A save replaces the whole record, so the dialog edits a draft over the record it loaded and the fields the form does not own ride along unchanged; `proxyEntries`, `egressPolicy`, and `evidencePolicy` are shown read-only. The form offers the backends `listBackends` declares, and a record that selects none authorizes no backend. A save or a delete reads the listing again. The checkup card can ask this card to open its dialog: both are separate registrations, so the request is a bare observable source owned by `apply` that reaches this card through its `hooks` compartment. Under `open` authorization the card is titled as optional and states that commands run without a grant and that the records only mark a scope and carry notes; the warning that an empty host selection stops every call is shown under `strict` alone.

The configuration checkup card opens with three steps under `open` authorization — declare execution hosts, declare tools, start probing — and with a fourth between the second and the last under `strict`: write an authorization and tick its hosts. Each step carries a status dot, one plain sentence, and one action: the first two copy the `cordis.yml` fragment of the lab-local environment template, the authorization step asks the authorization-scope card to open its dialog, and the probe step starts a first probe on a machine that has none and otherwise forces a new one. The full evidence sits behind a details disclosure: for every declaration, authorization, and probe item one of four states — configured, not configured, not applicable, needs attention — with the place it is configured and the next step when it is not in order, and every check of every backend repeated in a matrix. Under `strict`, an authorization without a window is marked as needing attention, with the step that gives it an expiry; under `open`, every authorization item is shown as it stands, an empty store is not applicable, and no item asks for attention. The card changes no configuration: only the authorization records are writable there, and every declaration of a backend, a tool, or the egress policy is changed in `cordis.yml` alone.

The score card saves a score point the moment the operator acts on it: the switch saves on click, and the name and cap fields save on blur or Enter. A row whose save is in flight is disabled and drops a second gesture. A refused write shows the owning service's own reason and puts the edited field back to what the ledger holds; an accepted write reads the list again and marks the row as saved. The card also records the operator's human score of an engagement the main panel's namespace lists. Every write control is hidden while the session may not call the endpoint behind it.

<a id="orchestration-page"></a>
## Orchestration page
The page is a second `settings.section` entry, id `security-orchestration`, at order 6: directly after Security research (5) and still before Models (10), so the official sections keep their relative order. It shows the declared composition of the six security-research presets in a fixed order — command (`security-research`), recon (`security-recon`), attack-surface review (`security-assess`), vulnerability verification (`security-vuln`), exploitation (`security-exploit`), and internal lateral movement (`security-internal`) — each as a section of its own with the preset's localized name, its localized description, and its declared child plugin list as plain text. Each section starts collapsed and carries one toggle that expands or collapses it; the composition text exists only while its section is expanded, and the page offers no other control, because a composition is the deployment's declaration and changing `cordis.yml` takes a Host restart, so a refresh could only answer the text the page already shows. A section's read status shows in its head whether the section is collapsed or expanded, so a pending or failed read is never hidden behind the toggle. The expansion state belongs to the mounted section alone: nothing remembers it across a remount, so a page opened again starts with the six sections collapsed. The view is registered inside the Remote access gate of `agentPresets/list`, so a session that may not read the roster sees the page's own unavailable state in its place; the page itself never disappears. A preset whose composition cannot be read shows the reason in its own section and the other five stay. The official Agent presets page already covers every preset of a deployment, so this page shows the security-research line alone.

<a id="session-panel-section"></a>
## Session panel section
The section sits at order 210, after subagents and before shared tasks. It shows the preset the live Session runs and how many of its direct subagents are active; it shows no engagement, no score, and no phase. The preset comes from the live `agentPreset` projection, never from the stored log. The stored log is read once per Session id, only to learn whether the Session was created under or ever selected `security-research`; when it was and the live preset is something else, the section warns that the authorization guard and the security tools are no longer in the Session and offers a new security-research Session. A read of the stored log that fails proves nothing, so the section stays silent.

<a id="environment-row"></a>
## Environment row
The row is registered only while the main view's Session runs the `security-research` preset. It shows the number of declared execution hosts, what their egress records prove, the authorization mode in force — the number of grants under `strict`, `Authorization open` under `open` — and how many of the declared tools the last probe found. A fact the session may not read, a read that failed, and a deployment that declares nothing each show their own state.

## Model Experience

None, as this package renders browser settings surfaces over the `securityAdmin` Remote namespace and touches no prompt, message, schema, stream, or tool result.

#### KV Cache effect

None; the package never assembles or sends provider requests.

## Known Limitations and Deferred Work
- Five of the six cards are read-only; the authorization-scope card's grant writes and the score card's score-point and human-score writes are the only write paths, and both go through the owning services. The Orchestration page reads only.
- A score point is saved on the gesture itself, so a refused value never stays in the field: the row returns to the stored value and the service's reason shows under the list. A name the service stores trimmed is read back from the ledger rather than from the field.
- The card and list registrations gate on one endpoint each: the endpoint whose absence makes the card or the list meaningless. Every other endpoint a card calls is gated inside the card with the access seat, which hides the control or shows the unavailable state for that part alone.
- The authorization dialog's field checks are early hints only: the owning service still decides the record's size, its backend names, its advanced fields, and whether the store accepts the write, and a targets line the browser cannot read as a host is submitted unchanged for the service to refuse with its own reason.
- The knowledge-base and human-score reads depend on the main panel's `securityRange` namespace and the composition view on the `agentPresets` namespace; a composition without them shows that the read is unavailable instead of failing.
- The human-score form takes OPSEC deduction codes as free text, because no endpoint lists the codes a deployment declares; an unknown code is refused by the owning service and its reason is shown.
- The preset-fallback alert needs a stored log: a live Session with no stored log, an unknown Session id, and a failed read all leave the section silent, and the alert never appears while the live projection carries no preset. A Session created under the security-research preset records no selection of it, so the alert reads the creation header's preset as well as the selections.
- The Environment row is registered from the main view's Session only; a Session shown in another surface keeps its own panel section without the row.
- The section and the row hold no state across remounts; each mount reads its facts again.
