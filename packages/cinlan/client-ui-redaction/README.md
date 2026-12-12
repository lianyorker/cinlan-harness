---
description: "Browser surfaces for outbound request redaction: the Redaction settings section and the Redaction right-column tab over the redaction Remote namespace."
kind: "package-reference"
---
# @cinlan/clh-client-ui-redaction

English | [中文](README.zh.md)

## Summary
Use this package to add the redaction interface to a Cordis profile. The browser half mounts the generated `redaction` Remote contribution and registers two surfaces over it: the **Redaction** section of the Settings page, where a person switches redaction on and edits what it masks, and the **Redaction** tab of the right Sidebar, which shows what the on-screen Session had masked before a request reached the model. The package runs no rule itself: the Host service of `@cinlan/clh-cinlan-redaction` computes every preview and stores every setting.

## Table of Contents
- [Use this package](#use-this-package)
- [Settings section](#settings-section)
- [Right-column tab](#right-column-tab)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
Mount the package through `@cinlan/cinlan-redaction-bundle`, which inserts its row beside the row of `@cinlan/clh-cinlan-redaction` whose service answers the namespace this entry mounts. A composition without that service answers `redaction/service-unavailable`, and the surfaces then show that failure instead of an empty page.

<a id="settings-section"></a>
## Settings section
The section is one `settings.section` entry, id `redaction`, at order 7: after the two security research pages (5 and 6) and before Models (10). It is registered while the current Peer may call `redaction/describe`; a Peer that may read the settings but not call `redaction/update` sees the page read-only, with every control disabled and a note that says why.

| Card | Reads | Writes |
|---|---|---|
| Status | `describe`: whether redaction is on, the first eight characters of the rule fingerprint, whether the placeholder key is stored, and the requests, replacements, warnings, and blocks of the last seven days | none |
| Master switches | `describe` | `secrets`, `personal` |
| Categories | `describe` | `kinds.<kind>` |
| Keywords | `describe` | `words`, `wordsAnyCase`, `wordsWhole` |
| Custom rules | `describe` | `rules` |
| Never redact | `describe` | `allow` |
| Action on a match | `describe` | `actions`, as one object |
| Try it | `preview` | none |

A switch and an action save the moment they change. A keyword, a rule, and an exception save when their field loses focus or receives Enter; an entry the person added and left empty is not saved. Every write carries the revision the page last read.

A host name and a public IP address carry a note beside their switch: both often misjudge in a penetration-testing session and are off by default.

The action card lists every placeholder kind the Host service can produce, the keyword kind, and one entry per kind name the custom rules declare. A kind absent from `actions` redacts.

<a id="right-column-tab"></a>
## Right-column tab
The tab type is registered for every Session and is offered on the guide page. Its body shows four facts of the on-screen Session: the number of listed requests, the replaced occurrences they add up to, how many of them were blocked, and the rule version in force. Below them it lists the latest 50 request records with their time, model, values found, replaced occurrences, duration, and whether the request was blocked.

The body reads once when it mounts and again on each refresh button press and each session notification of a turn that started or finished and of a user message that arrived. It polls nothing.

A record holds no value text. The detail of the picked record has three views while the record carries excerpts: the rewritten text of each changed field with its placeholders marked, the same text with each placeholder shown as the masked head and the length of its value, and the hit table (the kind, the request field, the masked head, the length, the placeholder, the count, and the action of each value, with the rewritten text around the placeholder). A record written before excerpts has the hit table only. The excerpts are cut from the rewritten text, so the tab shows no original text and no comparison of the two, because the namespace answers none of them.

While redaction is off, the body keeps the summary and says in one sentence where redaction is switched on. A Session without a record shows an empty state.

The body is registered while the current Peer may call `redaction/listRequests`; otherwise the tab shows that the Session may not read the records.

## Model Experience

None, as this package renders browser surfaces over the `redaction` Remote namespace and touches no prompt, message, schema, stream, or tool result.

#### KV Cache effect

None; the package never assembles or sends provider requests.

## Known Limitations and Deferred Work
- The settings section holds no state across remounts; each mount reads the settings again.
- A session notification moves the tab's counter for every Session, so the body may read again after a notification of a Session that is not on screen.
- The tab lists at most 50 records and offers no paging; a Session with more records shows its latest 50.
- While redaction is off, the tab says where it is switched on and opens no Settings panel: no framework seat lets a feature plugin open the Settings panel of another package.
- The rule editor checks only that a kind name is present before it saves; the owning service validates the prefix, the regular expression, and the kind name, and its reason shows under the page.
