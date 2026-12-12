---
description: "Profile bundle that mounts the outbound request redaction Host service into a Cordis profile."
kind: "package-reference"
---
# @cinlan/clh-cinlan-redaction-bundle

English | [中文](README.zh.md)

## Summary
Use this package to add outbound request redaction to a Cordis profile. The bundle patch inserts two rows: `cinlan-redaction`, which mounts `@cinlan/clh-cinlan-redaction`, the Host service behind the `redaction` Remote namespace that replaces secrets and personal data in the text sent to model providers with placeholders, restores the placeholders in model replies, and records each rewritten request in the Session log; and `client-ui-redaction`, which mounts the browser surfaces of that service: the Redaction settings section and the Redaction tab of the right Sidebar.
## Table of Contents
- [Mounting](#mounting)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="mounting"></a>
## Mounting
The factory web profile template lists this bundle after `@cinlan/cinlan-account` and `@cinlan/clh-cinlan-security-bundle`, and the desktop profile derives from the web template, so a new installation carries the service. Redaction is off until a person switches a finder on in Settings, so mounting this bundle changes no request and writes no record. A profile that does not want the service removes the bundle from its bundle list; a profile whose template predates the bundle adds it.
The row carries no configuration in the bundle patch. The settings live in the plugin's profile entry as the volatile fields of `@cinlan/clh-cinlan-redaction` `Config`, which the Settings page and the `redaction` Remote namespace write. A patch layer of the profile that targets the row `cinlan-redaction` replaces its whole `config`.
## Dev Note
- The bundle carries no code: `cordis.patch.yml` inserts the plugin rows, and `@cinlan/clh-cinlan-redaction`, `@cinlan/clh-client-ui-redaction`, and the running clh come from the same installation.
<a id="model-experience"></a>
## Model Experience

None, as this bundle only inserts plugin rows and touches no prompt, message, schema, stream, or tool result.

#### KV Cache effect

None; the bundle never assembles or sends provider requests.
<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work
- The bundle mounts the Host service and its browser surfaces together; a profile that wants the service without the interface removes the row `client-ui-redaction` in a later patch layer.
- The service needs the model runtime, the Session store, and the Settings service of the base composition; a profile that mounts this bundle without them rewrites no request and answers `redaction/service-unavailable` to its settings methods.
