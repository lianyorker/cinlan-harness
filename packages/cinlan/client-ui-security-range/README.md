---
description: "Browser panel for security research: the sidebar entry, the read-only engagement page with its asset, finding, evidence, residual-unknown, score, knowledge-base, and report tabs, and the two read-column pages, over the securityRange Remote namespace."
kind: "package-reference"
---
# @cinlan/clh-client-ui-security-range

English | [中文](README.zh.md)

## Summary
Use this package to add the Security research panel to a Cordis profile. The browser half mounts the generated `securityRange` Remote contribution, registers the sidebar entry, and registers the main panel the entry opens; the panel selects one engagement, switches between its seven read-only tabs, refreshes what it shows, and starts a security-research Session with an editable opening prompt.
## Table of Contents
- [Use this package](#use-this-package)
- [Panel](#panel)
- [Right column](#right-column)
- [New security session](#new-security-session)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
Mount the package beside `@cinlan/clh-cinlan-security-range`, whose Host service answers the namespace this entry mounts, and beside `@cinlan/clh-client-ui-workspace`, whose navigation starts the Session. The entry injects `remote`, mounts `securityRange`, and then registers its surfaces; a profile without the Host row has no namespace to mount and the row fails at load.

<a id="panel"></a>
## Panel
The sidebar entry sits at order 8 in `sidebar.panellist` and selects the `security-range` main panel. The page lists the engagements the Host ledger holds in a selector beside the record count and shows the selected engagement in seven tabs; every table is drawn by the tab body itself.
| Tab | Reads | Shows |
|---|---|---|
| Assets | `listAssets` | Target, kind, ports, fingerprint, priority, status, and last-seen instant |
| Findings | `listFindings` | Target, title, severity, action, status, evidence ids, and creation instant |
| Evidence | `listEvidence` | Id, operation, confidence, source, status, and creation instant, filtered by audit state |
| Residual unknowns | `listResidualUnknowns` | Question, domain, status, severity, and recommended probe, filtered by lifecycle state |
| Score | `getScoreBoard` and `listScoreHits` | Total, per-point and per-group shares, cap usage, dedup buckets, unverified evidence count, pending human review, and the hit table |
| Knowledge base | `listPocs` | Title, kind, fingerprint, worked and failed counts, and last-used instant, narrowed by a fingerprint field |
| Report | `getReport` | The exported Markdown report as plain text, with its path, its size, and a notice when the read bound cut it |

The evidence tab lists the operation and the metadata of a row and never its parameters or result. The score tab shows the machine score only and says that the human score is in the report and that the two scales are never added. An empty ledger, a tab the ledger has no rows for, a report that was never exported, and a failed read each show their own state. The refresh control in the header reads the engagements and the visible tab again and is disabled while a read is in flight.

Every surface lives inside the Remote access gate of the endpoint it reads: the entry and the page inside `remoteAccess.whenAccess('securityRange/listEngagements')`, and each tab body inside the gate of the endpoint that fills it — `listAssets`, `listFindings`, `listEvidence`, `listResidualUnknowns`, `getScoreBoard`, `listScoreHits`, `listPocs`, and `getReport`. A tab whose endpoint the current Peer may not call stays in the tab bar and shows that it is unavailable instead of disappearing.

<a id="right-column"></a>
## Right column
While the Session on screen runs the `security-research` preset, the plugin registers two read-only tab types in the right column: **Target details** reads `listAssets` and `listFindings`, and **Score details** reads `getScoreBoard` and `listScoreHits`. Both show the engagement the main panel selected, in the tables the panel's own tabs draw, and the score page shows the machine score only and repeats that the human score is in the report and that the two scales are never added. Each page keeps its own refresh generation, and a page whose endpoint the current Peer may not call shows that the session may not read it. A preset change or a replaced Session withdraws both pages.

The selected engagement is owned once per plugin fiber and handed to the main panel and both pages through their `hooks` compartment. The panel writes it through that owner's callbacks: the selector picks one, and every fresh listing settles it — the current engagement stays while the listing still holds it, otherwise the listing's first engagement takes over, and an empty listing clears it. The main panel registers into a root-scope slot and the pages into a session-scope one, and one declared store handle cannot span two scopes.

<a id="new-security-session"></a>
## New security session
The header button opens a dialog with an editable opening prompt — the targets, then the phase; it carries no authorization wording, because whether a call is allowed is the `security_*` tools' answer — and starts a Session through `ctx.uiWorkspace.startSession(undefined, { agentPreset: 'security-research', prompt, whenDraftExists: 'replace' })`. Workspace navigation reuses a blank Session or creates one, which is the only Session a preset locked on its first round can start on; a draft the reused blank still holds is replaced by the prompt. The dialog says that the new Session runs the security-research preset, the commander role.
## Model Experience

None, as this package renders a browser panel over the `securityRange` Remote namespace and touches no prompt, message, schema, stream, or tool result.

#### KV Cache effect

None; the package never assembles or sends provider requests.
## Known Limitations and Deferred Work
- The panel is read-only over the ledger: it offers no way to create, edit, or remove an engagement or any record of one. The new-session control starts a Session and writes nothing to the ledger.
- The report is shown as plain text in one `pre` element; no part of the Markdown is rendered as HTML.
- The score tab shows the machine score only; the operator's human score is not read over this namespace and stays in the report.
- The panel registers no settings section and no conversation section, and the right column holds exactly two pages: Target details and Score details.
- The page holds the engagement list in local state and each tab body holds its own page; the selection survives a remount only while the plugin fiber lives, and nothing else is cached.
- The right column offers no evidence preview: showing an evidence row's parameters or result needs its redaction coverage confirmed first. It offers no VM terminal: no Remote endpoint and no client stream channel carries one.
- The two right-column pages exist only while the Session on screen projects the `security-research` preset; the main panel itself lists engagements in every Session.
- A tab body shows the first page the Host answers; a ledger with more rows shows a note that the first page is on screen.
