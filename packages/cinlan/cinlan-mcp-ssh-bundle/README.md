---
description: "Profile bundle that mounts the cinlanMcpSsh host service and its SSH and MCP settings sections into a Cordis profile."
kind: "package-reference"
---
# @cinlan/cinlan-mcp-ssh-bundle

English | [中文](README.zh.md)

## Summary

Use this package to add MCP over SSH to a Cordis profile. The bundle patch inserts one plugin row that mounts `@cinlan/clh-cinlan-mcp-ssh`, the Host owner of the `cinlanMcpSsh` Remote namespace, whose browser half registers the SSH and MCP settings sections. A profile that lists this bundle after `@cinlan/clh-base` gains the SSH host list with connection tests and fingerprint pins, and an MCP server list that starts servers over SSH beside the local and HTTP servers the MCP manager already mounts.
## Dev Note

- The bundle itself carries no code: `cordis.patch.yml` inserts the plugin row, and the implementation package comes from the same installation as the running clh.

## Model Experience

None, as this bundle only inserts a plugin row and touches no prompt, message, schema, stream, or tool result.

#### KV Cache effect

None; the bundle never assembles or sends provider requests.

## Known Limitations and Deferred Work

- **No shipped profile template lists the bundle** — a profile gains the sections only when its own bundle list names it, and the installation carries it through `apps/cli`.
- **The service needs the MCP manager and a subprocess provider** — the row waits for the `subprocess` seam and the `mcp-manager` row, so a profile without them shows neither section.
