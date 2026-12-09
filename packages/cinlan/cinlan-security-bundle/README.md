---
description: "Profile bundle that mounts the security-research Host services and the browser panel into a Cordis profile."
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-bundle

English | [中文](README.zh.md)

## Summary
Use this package to add the Security research panel to a Cordis profile. The bundle patch inserts the Host rows of the security-research services — the ledger store, the ledger, the findings, the range listings, the authorization scope, the execution backends, the egress policy, and the toolchain — and one row that mounts `@cinlan/clh-client-ui-security-range`, the browser half that registers the sidebar entry and the main panel. A profile that lists this bundle gains the read-only ledger panel.
## Environment templates
`presets/environments/` holds copy-ready patch fragments for a machine that has just mounted this bundle: one execution host on this machine, one host reached over ssh, one jump chain, and one proxy pool, each declaring a toolchain. They are templates, not defaults: `package.json` lists none of them under `clh.bundle.patch`, so a profile gains them only when its own `cordis.patch.yml` or a `--patch` overlay carries them, and a restart applies them. `presets/environments/grants/` holds grant records that pass the authorization store's validation, and `presets/environments/tool-catalog.md` holds the probe and version commands of common tools. The [first-run guide](../../../docs/cookbook/security-research-first-run.md) walks through enabling one and running a first drill.
## Dev Note
- The bundle itself carries no code: `cordis.patch.yml` inserts the plugin rows, and the implementation packages come from the same installation as the running clh.
## Model Experience

None, as this bundle only inserts plugin rows and touches no prompt, message, schema, stream, or tool result.

#### KV Cache effect

None; the bundle never assembles or sends provider requests.
## Known Limitations and Deferred Work
- No shipped profile template lists the bundle; a profile gains the panel only when its own bundle list or a home-level patch names it.
- The rows are one unit: the browser row mounts a namespace the range row answers, and the ledger rows inject the store, so a profile that mounts only part of them fails at load.
- The factory patch inserts fourteen plugin rows with empty configuration, so a profile that mounts the bundle and nothing else declares no execution host, no tool, and no egress probe endpoint; the environment templates under `presets/environments/` are the copy-ready way to declare them.
