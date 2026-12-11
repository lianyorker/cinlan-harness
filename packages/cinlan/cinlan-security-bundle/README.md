---
description: "Profile bundle that mounts the security-research Host services and the browser panel into a Cordis profile."
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-bundle

English | [中文](README.zh.md)

## Summary
Use this package to add the Security research panel to a Cordis profile. The bundle patch inserts the Host rows of the security-research services — the ledger store, the ledger, the findings, the range listings, the authorization scope, the execution backends, the egress policy, and the toolchain — and one row that mounts `@cinlan/clh-client-ui-security-range`, the browser half that registers the sidebar entry and the main panel. A profile that lists this bundle gains the read-only ledger panel.
## Factory configuration
`cordis.patch.yml` configures two of the rows it inserts, so a profile that mounts this bundle and nothing else runs a command on this machine at once. `cinlan-security-backend` declares one `local` backend, `local-lab` (label `local-lab`), and `cinlan-security-toolkit` declares one tool, `curl`, which every supported platform ships. A patch layer of the profile that targets one of these rows replaces its whole `config` value and merges nothing: a profile that already declares its own `tools` list keeps exactly that list after the upgrade, and the factory `curl` row is neither added to it nor lost from the rows the profile leaves alone.
A tool declaration feeds the environment check and does not limit what runs: under the default `open` authorization a tool that is installed but not declared runs as well. To list an installed tool in the environment check, add its row to `cinlan-security-toolkit` `config.tools`; the rows of common tools are in `presets/environments/tool-catalog.md`. A declared tool that is not installed makes the toolchain check `blocked`.
## Environment templates
`presets/environments/` holds copy-ready patch fragments for a machine that needs more than the factory configuration: three tools on this machine, one host reached over ssh, one jump chain, and one proxy pool, each declaring a toolchain. They are templates, not defaults: `package.json` lists none of them under `clh.bundle.patch`, so a profile gains them only when its own `cordis.patch.yml` or a `--patch` overlay carries them, and a restart applies them. `presets/environments/grants/` holds grant records that pass the authorization store's validation; a grant is optional and only marks the scope and the notes of a range of targets, unless `cinlan-security-scope` is set to `authorization: strict`. The [first-run guide](../../../docs/cookbook/security-research-first-run.md) walks the default path and the optional steps.
## Dev Note
- The bundle itself carries no code: `cordis.patch.yml` inserts the plugin rows, and the implementation packages come from the same installation as the running clh.
## Model Experience

None, as this bundle only inserts plugin rows and touches no prompt, message, schema, stream, or tool result.

#### KV Cache effect

None; the bundle never assembles or sends provider requests.
## Known Limitations and Deferred Work
- No shipped profile template lists the bundle; a profile gains the panel only when its own bundle list or a home-level patch names it.
- The rows are one unit: the browser row mounts a namespace the range row answers, and the ledger rows inject the store, so a profile that mounts only part of them fails at load.
- The factory patch declares no egress probe endpoint and no tool beyond `curl`, until the profile's own patch declares more; the environment templates under `presets/environments/` are the copy-ready way to do so.
