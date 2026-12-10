---
description: "MCP over SSH: the SSH host list with connection tests and fingerprint pins, and the SSH and MCP settings sections, over the cinlanMcpSsh Remote namespace."
kind: "package-reference"
---

# @cinlan/clh-cinlan-mcp-ssh

English | [中文](README.zh.md)

## Summary

Use this package to run MCP servers on remote hosts over SSH and to manage both from Settings. The Host service behind the `cinlanMcpSsh` Remote namespace reads the OpenSSH client configuration, probes each host, keeps pinned host-key fingerprints, and registers every enabled SSH-transport MCP server with the [MCP manager](../../mcp/mcp-manager/README.md) as a stdio entry whose command is `ssh`. The browser half registers the SSH and MCP settings sections in eight languages. Nothing here is model-visible: the manager's mounted clients own the tools the model sees.

## Table of Contents

- [Use this package](#use-this-package)
- [SSH transport design](#ssh-transport-design)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

-----

<a id="use-this-package"></a>
## Use this package

Mount the package through [`clh-cinlan-mcp-ssh-bundle`](../cinlan-mcp-ssh-bundle/README.md), which inserts the `cinlan-mcp-ssh` row. The service waits for the `subprocess` seam and the `mcp-manager` row, runs `ssh` through that seam and never through a shell, and reads the OpenSSH configuration through [`clh-ssh-config`](../../util/ssh-config/README.md). The browser half mounts the generated Remote contribution and registers two settings sections: SSH (order 27) and MCP (order 28).

| Remote method | Returns | Purpose |
|---|---|---|
| `listHosts()` | `SshHostView[]` | Every concrete alias of the OpenSSH configuration with its resolved `user@host:port`, `IdentityFile`, and `ProxyJump`, then the manual hosts; the file is read on every call |
| `probeHost(alias)` | `SshProbeResult` | `ssh -o BatchMode=yes … <alias> true` classified as `reachable`, `unknown-key` with the offered SHA256 fingerprint, `changed-key`, or `unreachable` with ssh's output |

### Settings

Every setting is volatile and the Settings page edits it through the shared configuration form of the `cinlan-mcp-ssh` entry.

| Field | Default | Meaning |
|---|---|---|
| `connectTimeoutSec` | `10` | Seconds ssh waits for a TCP connection |
| `keepaliveSec` | `30` | Seconds between keepalive messages; `0` sends none |
| `defaultHost` | empty | Host a new SSH MCP server preselects |
| `extraSshOptions` | `[]` | Extra `-o` options for every connection, each `Keyword=value`; an option this package sets itself is refused |
| `unknownKeyPolicy` | `confirm` | `confirm` connects to an unpinned host only when the user already recorded its key; `pin` records an unknown key on first use |
| `changedKeyPolicy` | `reject` | A host whose key differs from the recorded or pinned one is refused |
| `hostKeyPins` | `{}` | Pinned SHA256 fingerprints by alias |
| `manualHosts` | `[]` | Hosts added by hand: an alias, its `user@host:port`, and the optional `label`, `identityFile` (`-i`), and `proxyJump` (`ProxyJump`) |
| `sshServers` | `{}` | SSH-transport MCP servers by server name; `host`, `command`, `args`, `env`, `enabled`, `startupTimeoutMs`, `toolLoading` |
| `sshExecutable` / `sshConfigFile` / `maxOutputBytes` / `graceMs` / `probeTimeoutMs` | `ssh`, `~/.ssh/config`, … | Deployment knobs: the executable, the configuration file, and the bounds of one ssh run |

The SSH section lists the hosts in two groups, from the configuration and added by hand, each row showing the alias, a monospace `user@host:port · identity · jump` line, and — once tested — the probe result. **Test connection** runs at once; a host whose key is not yet trusted shows its fingerprint with a **Trust this key** action, and the row menu holds **Untrust**, **Edit host**, and **Remove** (manual hosts). **Add host** opens a dialog with the alias, the `user@host:port`, an optional label, and an **Advanced** disclosure for the identity file and the jump host. The advanced settings — timeouts, the unknown-key policy, the changed-key policy, and extra options — are one staged form that a single Save writes; the block starts folded behind a disclosure, folding it keeps every staged draft, and the pinned fingerprints stay visible beside it. Leaving the section drops staged edits. The MCP section lists the manager's servers and this package's SSH servers with the status the manager streams; test and restart run at once, add and edit open a dialog whose Save writes at once, and delete and the enabled switch write in place — the manager's `servers` map for local and HTTP servers, this package's `sshServers` map for SSH servers — and the manager mounts each result.

### Host keys

A pinned alias connects with `-o UserKnownHostsFile=<Harness home>/state/cinlan-mcp-ssh/known_hosts -o HostKeyAlias=<alias> -o StrictHostKeyChecking=yes`. Before an SSH server for a pinned alias is registered, the service probes the host; when the offered fingerprint equals the pin and no key is recorded yet, one more connection with `StrictHostKeyChecking=accept-new` records the key. A mismatch records nothing, so ssh refuses the connection. Removing a pin removes the alias's recorded key. An unpinned alias follows `unknownKeyPolicy` against the user's own `known_hosts`.

<a id="ssh-transport-design"></a>
## SSH transport design

An SSH-transport server becomes an MCP manager registration rather than a new mcp-client transport. The registered entry is `transport: stdio` with `command` set to `ssh` and `args` set to the connection options, the destination, `--`, and the remote command line: `env` with the server's variables, then the command and its arguments, each word quoted for the remote login shell, which re-parses the line ssh concatenates. `${credential:REF}` templates resolve inside each argument before ssh starts, as for any stdio server.

This keeps mcp-client and the manager unchanged: their entry validation, hot mount, status, probe, restart, and credential templates apply to SSH servers as they are, and the SSH specifics — connection options, key pins and policies, remote environment quoting — stay in this package. The cost is that SSH servers live in this package's `sshServers` map, not in the manager's `servers` map, and are registered while enabled: the enabled switch registers or unregisters the server instead of toggling a manager entry. A dedicated transport would have put SSH fields into mcp-client's configuration union, its credential binding, its probe, the manager's flat entry schema, and the generated configuration catalog, for one consumer.

## Model Experience

Indirectly, through the MCP manager instances it registers: their server-qualified tools and server instructions enter requests exactly as the [mcp-client README](../../mcp/mcp-client/README.md#model-experience) documents; this package adds no prompt section, tool, or session event.

#### KV Cache effect

No direct invalidation; registering, re-registering, or unregistering an SSH server changes tool definitions as the mcp-client README documents for a mount, rebuild, or unmount.

## Known Limitations and Deferred Work

- **The remote host needs a POSIX login shell** — the remote command line is quoted for a POSIX shell and started through `env`; a host whose login shell is `cmd.exe` does not run SSH-transport servers.
- **A pin is verified before registration, not at every connection** — the connection trusts the key recorded in the pin file; a key that changes after registration is refused by ssh, and a key that changes between the pin-recording probe and the first connection is recorded instead.
- **SSH servers are not in the manager's `servers` map** — Settings edits them in this package's `sshServers` map, and a profile patch that sets the manager's `servers` does not list them.
- **Manual hosts accept `user@host:port` only** — IPv6 literals and hosts with spaces in the user name are refused.
