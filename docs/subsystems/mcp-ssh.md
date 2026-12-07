# MCP over SSH

English | [中文](mcp-ssh.zh.md)

One Host service serves Cinlan's SSH and MCP settings sections. It is not model-visible: it answers browser calls over its Remote namespace, registers no prompt, tool, or session event, and hands its SSH-transport MCP servers to the [MCP manager](mcp.md), whose mounted clients own what the model sees.

## SSH hosts and servers

[`clh-cinlan-mcp-ssh`](../../packages/cinlan/cinlan-mcp-ssh/README.md) owns `ctx.cinlanMcpSsh`, the Host side of the `cinlanMcpSsh` Remote namespace. It lists the hosts the SSH settings section shows — every concrete alias of the OpenSSH client configuration with its resolved `user@host:port` and `ProxyJump`, read through [`clh-ssh-config`](../../packages/util/ssh-config/README.md), then the hosts added by hand — and probes one host by running `true` over SSH in batch mode, classifying the outcome as reachable, an unknown host key with the offered fingerprint, a changed host key, or unreachable with ssh's own output. Pinned fingerprints live in the plugin's settings; the service records a pinned host's key in a known-hosts file under the Harness home only after the host offered the pinned fingerprint, and every connection to a pinned alias consults that file alone, so a key that later differs is refused by ssh itself.

The same service owns the SSH-transport MCP servers. For each enabled server it registers a stdio entry with the MCP manager whose command is ssh with the connection options, the destination, and the quoted remote command line; the manager mounts, probes, restarts, and streams its status like any other server. A changed, disabled, or removed server is unregistered, and a pin the host's key does not match records nothing, so the connection refuses the host.

The wire types are documented with the Remote calls in the package README: the host view, the probe result, the manual host, and the SSH server entry.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
