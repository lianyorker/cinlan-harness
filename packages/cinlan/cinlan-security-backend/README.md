---
description: "Security research execution backends: the declared local and ssh-exec backends behind ctx.securityBackend, their bounded runs, and the guarded security_exec tool."
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-backend

English | [中文](README.zh.md)

## Summary
Use this package to run a security-research command on a machine the authorization allows. The Host service owns the declared backends — this machine, or a host reached with the plain `ssh` client — and runs one command on one of them under a time, output, and concurrency bound. The session entry registers the `security_exec` tool and declares it guarded; a session that does not mount that entry has no such tool, and the Host service registers no tool and no listener of its own. An `ssh-helper` backend runs through the official ssh service and the helper installed on its host, `openTerminal()` opens one managed persistent session on a backend, `openTunnel()` opens one dynamic-forward tunnel whose traffic leaves from an `ssh-exec` backend's host, and a backend that declares a proxy pool wraps a command so it leaves through one entry of that pool. The persistent terminal is a service capability: no tool of this package offers it to a model.
## Table of Contents
- [Use this package](#use-this-package)
- [Backends](#backends)
- [Runs](#runs)
- [Session entry](#session-entry)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
Mount the Host service wherever the security-research composition lives, and mount `@cinlan/clh-cinlan-security-backend/session` only in the context whose calls it should offer `security_exec` to — an Agent's setup context or a preset row. The service injects `subprocess` and needs no other provider.
| Method | Returns | Purpose |
|---|---|---|
| `register({ id, kind, label, ssh?, concurrency?, proxy? })` | `() => Promise<void>` | Declares one backend and returns the disposer that withdraws it |
| `describe(backendId)` | `BackendView` | Answers one backend's kind, label, resolved ssh connection facts, its own concurrency limit, and proxy pool |
| `ids()` | `readonly string[]` | Answers the ids of every registered backend, in registration order |
| `run(backendId, { argv, timeoutMs, signal, proxyEntryId? })` | `RunResult` | Runs one command on one backend under the service's bounds, through one pool entry when the request names it |
| `registerGate(gate)` | `() => Promise<void>` | Registers one policy the `security_exec` tool body consults before it runs a command |
| `gates()` | `readonly SecurityExecGate[]` | Answers the registered gates, in registration order |
| `registerProxyPolicy(policy)` | `() => Promise<void>` | Registers one policy that states which declared tools accept proxy arguments |
| `proxyArgs(program)` | `readonly string[] \| undefined` | Answers the proxy argument template one program is declared with |
| `openTunnel(backendId, { signal?, timeoutMs? })` | `SecurityTunnel` | Opens one dynamic-forward tunnel whose traffic leaves from the backend's final host |
| `putFile(backendId, { localPath, remotePath, signal, timeoutMs? })` | `FileTransferResult` | Copies one file from this machine to the backend's final host |
| `getFile(backendId, { remotePath, localPath, signal, timeoutMs? })` | `FileTransferResult` | Copies one file from the backend's final host to this machine |
| `openTerminal(backendId, { rows, cols, terminalType, signal, timeoutMs? })` | `SecurityTerminalHandle` | Opens one managed persistent terminal channel on one backend |

A `RunResult` is `{ exitCode, stdout, stderr, truncated, durationMs }`; `exitCode` is null when a signal ended the command. Every failure is a `SecurityBackendError` with one of the stable codes `SECURITY_BACKEND_INVALID`, `SECURITY_BACKEND_ALREADY_REGISTERED`, `SECURITY_BACKEND_UNKNOWN`, `SECURITY_BACKEND_BUSY`, `SECURITY_BACKEND_TIMEOUT`, `SECURITY_BACKEND_ABORTED`, `SECURITY_BACKEND_SPAWN_FAILED`, `SECURITY_BACKEND_UNREACHABLE`, `SECURITY_BACKEND_HOST_KEY_UNKNOWN`, `SECURITY_BACKEND_HOST_KEY_CHANGED`, `SECURITY_BACKEND_HOP_UNREACHABLE`, `SECURITY_BACKEND_HOP_UNTRUSTED`, `SECURITY_BACKEND_NESTED_UNSUPPORTED`, `SECURITY_BACKEND_CHANNEL_UNAVAILABLE`, `SECURITY_BACKEND_FILE_TOO_LARGE`, `SECURITY_BACKEND_FILE_TRANSFER_FAILED`, `SECURITY_BACKEND_HELPER_CHAIN_UNSUPPORTED`, `SECURITY_BACKEND_HELPER_UNAVAILABLE`, `SECURITY_BACKEND_HELPER_MISMATCH`, `SECURITY_BACKEND_SANDBOX_DENIED`, and `SECURITY_BACKEND_TUNNEL_FAILED`.
### Deployment knobs
| Field | Default | Meaning |
|---|---|---|
| `backends` | `[]` | Backends registered when the service loads |
| `maxTimeoutMs` | `300000` | Longest budget one run may ask for |
| `maxOutputBytes` | `262144` | Bytes retained per output stream |
| `maxConcurrentPerBackend` | `2` | Commands one backend admits at once, unless its declaration states its own limit |
| `sshExecutable` | `ssh` | ssh executable the subprocess provider resolves |
| `sshConfigFile` | `~/.ssh/config` | OpenSSH configuration the ssh-exec provider resolves aliases from |
| `connectTimeoutSec` | `10` | Seconds ssh waits for a TCP connection |
| `graceMs` | `2000` | Milliseconds the subprocess provider may spend terminating a command |
| `maxFileBytes` | `67108864` | Longest file one file-channel call may move |
| `scpExecutable` | `scp` | scp executable the subprocess provider resolves |
| `helperRequestTimeoutMs` | `30000` | Deadline of one request to an installed helper |
| `tunnelTimeoutMs` | `15000` | Milliseconds a tunnel may take to accept connections on its local port |

<a id="backends"></a>
## Backends
A backend declares `{ id, kind, label, ssh?, concurrency? }`. An id is declared once: a second declaration of the same id is rejected with `SECURITY_BACKEND_ALREADY_REGISTERED` instead of replacing the first.
### local
The host is the backend. The command starts through the subprocess seam with its program resolved on this machine's `PATH`; no shell interprets it.
### ssh-exec
`ssh` is started as `ssh <options> -- <destination> <quoted remote words>`. The options are `BatchMode=yes`, `ForwardAgent=no`, `ConnectTimeout=<connectTimeoutSec>`, `StrictHostKeyChecking=yes` or `accept-new`, and the declared identity file and port. Option parsing ends before the destination, and every remote word is quoted for the remote login shell, which re-parses the command line ssh assembles. A remote host needs no installed helper.

`ssh.target` is an alias of `sshConfigFile` or `user@host[:port]`. An alias keeps its own `HostName`, `User`, `Port`, `ProxyJump`, and `IdentityFile` — ssh applies them, and this package adds only the `user`, `port`, and `identityFile` the declaration states. `describe()` answers the resolved connection as an `SshHostView`, so a settings surface can show what a backend will use. `hostKeyPolicy` defaults to `strict`, which refuses a host whose key is unrecorded; `accept-new` records an unknown key on first use and still refuses a key that later differs.
### ssh-helper
An `ssh-helper` backend runs its commands, files, and terminals through the official ssh service (`@cinlan/clh-ssh`) and the version-matched helper installed on its host: the service builds one isolated Cordis world per backend that mounts the official filesystem, subprocess, and sandbox providers, so every effect travels the official helper protocol. `ssh.helper` states `{ path, helperHash, launch, workspace, sandbox? }`. A helper whose digest or launch kind differs from the declaration is refused with `SECURITY_BACKEND_HELPER_MISMATCH`, a host without a usable helper with `SECURITY_BACKEND_HELPER_UNAVAILABLE`, and both refusals name three ways forward: an `ssh-exec` backend, a matching helper on that host, or an equivalent declared tool. `describe()` answers `helper: { state, launch, helperHash, capabilities, detail }`, and a helper that cannot be read is `unknown`, never ready. A declared `sandbox.mode` confines the command on the remote host; a denied command, or a confinement runner that failed to start it, fails with `SECURITY_BACKEND_SANDBOX_DENIED` instead of returning a result.

The channel keeps the trust of the declared connection. It walks the chain first, exactly as an ssh-exec run does, and it refuses every declaration it cannot carry **before it opens any connection**, with `SECURITY_BACKEND_HELPER_CHAIN_UNSUPPORTED`: a jump chain of any kind, `hostKeyPolicy: "accept-new"`, an `identityFile` the OpenSSH configuration does not state, and a `port` the configuration does not state. The official connection always uses `BatchMode=yes`, `ForwardAgent=no`, `StrictHostKeyChecking=yes`, and no forwarding, so a declaration that needs one of the refused facts would otherwise run on a connection other than the declared one. The channel opens no reverse forward, so `forward` fails with `SECURITY_BACKEND_CHANNEL_UNAVAILABLE`. `putFile()` and `getFile()` move one file through the helper's remote filesystem; one helper write accepts at most 8 MiB, and a larger file is refused with `SECURITY_BACKEND_FILE_TOO_LARGE`.

### Jump chains
A backend reaches its host through one of three chains, and `describe()` answers which one with `chain`, `trust`, and one `hops` entry per host — outermost first, the last one the final host.

An alias's own `ProxyJump` list is expanded into one hop per entry and stated on the command line as `-J <spec>[,<spec>…]`, so the chain that is probed is the chain that is executed; a jump alias's own `ProxyJump` is not applied on top. A declaration may instead state `ssh.jump`, which replaces the alias's list — stating both is refused with `SECURITY_BACKEND_INVALID`. `ssh.nested: true` requires `jump` and reaches the final host by starting a second ssh on the jump host: `ssh <jump options> -- <jump destination> <every inner word quoted again>`. Two layers of POSIX single quotes keep the layers apart, so the inner ssh receives the argv a direct execution would receive, word for word. A nested chain reports `trust: "low"`: the command and its output pass through the jump host's shell.

Every hop carries `BatchMode=yes`, `ForwardAgent=no`, `ConnectTimeout`, its own `StrictHostKeyChecking`, and its own identity file; no hop forwards the agent. A hop OpenSSH reaches with its own `-J` sub-connection cannot receive those options, so `ssh -G <spec>` is read for it before anything runs: a hop whose effective configuration forwards the agent or accepts an unrecorded host key is refused with `SECURITY_BACKEND_HOP_UNTRUSTED`. A jump's `identityFile` must be the key its alias's own configuration states, because `-J` cannot carry `-i`; any other value is refused.
### Probing
Every ssh-exec run walks its chain before it executes anything: one `ssh <options> [-J <chain>] -v -- <destination> true` per hop, each through the hops in front of it, classified with the four verdicts `cinlan-mcp-ssh` owns — `reachable`, `unknown-key`, `changed-key`, `unreachable`. Only a chain whose every hop is `reachable` executes. A hop that declares `pin` must offer exactly that SHA256 fingerprint; a fingerprint that cannot be read is a refusal, not a pass. A single-hop backend keeps the codes `SECURITY_BACKEND_UNREACHABLE`, `SECURITY_BACKEND_HOST_KEY_UNKNOWN`, and `SECURITY_BACKEND_HOST_KEY_CHANGED`; a chain of several hops names the refusing hop in `SECURITY_BACKEND_HOP_UNREACHABLE` or `SECURITY_BACKEND_HOP_UNTRUSTED`. The final hop of a nested chain is probed through the jump host's login shell, so a jump shell that does not parse POSIX quoting ends in `SECURITY_BACKEND_NESTED_UNSUPPORTED` instead of an execution.

### Proxy pool
A backend may declare `proxy: { entries, wrapper, stageEntries? }`: the SOCKS endpoints that already listen on that backend, the program that makes a command use one of them, and the entry each action class leaves through by default. An entry is `{ id, endpoint, label? }`, and `endpoint` is a loopback address and port on the backend, such as `127.0.0.1:1080` — the form an attack environment's own pool offers. `wrapper` is `{ program, args }`: the literal word `{entry}` inside an argument is replaced by the selected entry's endpoint, and every word of the command follows unchanged, so no shell reads the result. `stageEntries` maps an action class to an entry id, and an action it does not name runs without a proxy.

A pool may also declare `confPath`: the path template of the wrapper configuration that already exists on the backend, in which `{entry}` and `{entryId}` name the selected entry's endpoint and id. The literal word `{conf}` in a wrapper argument expands to that path, so `proxychains4 -f {conf} <command>` selects the configuration of the entry the call leaves through. This service writes no file on a backend: it names a configuration that is already there.

A declaration is refused at load with `SECURITY_BACKEND_INVALID` when an endpoint is not a loopback address and port, an id is empty or repeated, a stage names an entry the pool does not declare, two stages name the same entry — a stage never reuses another stage's egress — the wrapper is missing, empty, or a program that sets environment variables or interprets a command line, `confPath` is empty, or a wrapper argument names `{conf}` while no `confPath` is declared.

`run()` wraps the command when the request names `proxyEntryId`: the wrapper program, its arguments with the endpoint substituted, and then the command's own words, all on the final hop and after the chain has been walked. A request that names an entry the backend does not declare fails with `SECURITY_BACKEND_INVALID` before anything connects. `describe()` answers the pool with its entries and stage defaults, so a preflight and a settings surface read the same declaration.

<a id="runs"></a>
## Runs
One run is bounded three ways. Its budget is the smaller of the request's `timeoutMs` and `maxTimeoutMs`; a command that exceeds it has its whole process range terminated and fails with `SECURITY_BACKEND_TIMEOUT`. Each output stream keeps its first `maxOutputBytes` bytes, a multi-byte character the limit cuts is dropped whole, and `truncated` reports whether anything was dropped. A backend admits `concurrency` commands at once and refuses the next one with `SECURITY_BACKEND_BUSY`, which is retryable; nothing queues. `describe()` answers that limit as `concurrency`, and answers `null` when the declaration states none, in which case `maxConcurrentPerBackend` applies. The caller's `signal` terminates the command the same way a spent budget does.

The service writes no state. One `security_exec` call logs the backend id, the action, the target, the grant id, the exit code, and the duration; the command line itself is not logged.
### File channel
`putFile()` and `getFile()` move one file with `scp -O <options> -- <source> <target>`: the port flag is uppercase `-P`, the remote path is quoted for the final host's shell, and a jump chain is stated as `-o ProxyJump=<chain>`. The chain is walked first. A local backend has no file channel, and a nested chain is refused with `SECURITY_BACKEND_CHANNEL_UNAVAILABLE`, because a transfer would have to land the file on the jump host. Both directions hold the file to `maxFileBytes`: an upload above it is refused before scp starts, and a download above it is removed and refused. A transfer scp could not complete fails with `SECURITY_BACKEND_FILE_TRANSFER_FAILED`.
### Persistent terminal channel
`openTerminal(backendId, { rows, cols, terminalType, signal, timeoutMs? })` opens one managed persistent session and answers `{ id, backendId, pid, done, write, onData, resize, close }`. An `ssh-helper` backend opens the official remote terminal of its helper channel; an `ssh-exec` backend starts `ssh -t <options> [-J <chain>] -- <destination>` through the official subprocess seam, so the session is a managed process range and never a bare child process. Both walk the chain first, and a nested chain is refused with `SECURITY_BACKEND_CHANNEL_UNAVAILABLE` before anything connects. The channel counts against the backend's concurrency limit until `close()` settles, `close()` is idempotent and awaits the quiescence of the whole process range, a caller abort or a spent `timeoutMs` closes it, and the service closes every channel it owns when it unloads or when the backend's declaration is withdrawn. A local backend needs no channel: the refusal names the host's own terminal service.

### Dynamic-forward tunnel
`openTunnel(backendId, { signal?, timeoutMs? })` opens one tunnel and answers `{ id, backendId, localPort, done, close }`: a SOCKS endpoint on a loopback port of this machine whose connections the backend's final host opens, so a command that runs here reaches its target from there. The client is started as `ssh -N -D 127.0.0.1:<localPort> <options> [-J <chain>] -- <destination>` through the official subprocess seam, with no remote command and with `ExitOnForwardFailure=yes`, so a client that cannot bind its port exits instead of forwarding nothing. The chain is walked first, exactly as a run walks it, and nothing is opened unless every hop answers. The local port is one the operating system names as free, which is a race the caller does not own: another process may take it before the client binds it, in which case the client exits and the tunnel fails. The tunnel is ready once that port accepts a connection while the client is still running; a tunnel that never becomes ready within `tunnelTimeoutMs`, or whose client exits first, has its whole process range terminated and fails with `SECURITY_BACKEND_TUNNEL_FAILED`. A `local` backend, an `ssh-helper` backend, and a nested chain have no tunnel and are refused with `SECURITY_BACKEND_CHANNEL_UNAVAILABLE` before anything connects. The tunnel counts against the backend's concurrency limit until `close()` settles, `close()` is idempotent and awaits the quiescence of the whole process range, a caller abort closes it, and the service closes every tunnel it owns when it unloads or when the backend's declaration is withdrawn. `security_exec` opens one tunnel per call and closes it in every outcome; no tunnel outlives a command.

### Reverse forward
A run request may carry `forward: { remotePort, localHost, localPort }`, which adds `-R <remotePort>:<localHost>:<localPort>` to the final hop — inside the inner ssh of a nested chain as well. Ports must be integers between 1 and 65535 and the local host a bare host or an IP address; anything else fails with `SECURITY_BACKEND_INVALID` before a connection is opened. `security_exec` does not expose `forward`: only a caller of the service can open one.

<a id="session-entry"></a>
## Session entry
`@cinlan/clh-cinlan-security-backend/session` is a function plugin that injects `securityBackend`, `securityScope`, `tools`, `securityEgress`, and `securityToolkit`. It declares `security_exec` guarded — target argument `target`, action argument `action` — and registers the tool in the context that mounts it. A missing injection keeps the entry inactive, so a composition without the egress or toolchain service offers no `security_exec` at all. The guarded-tool registry is reference-counted, so several Agents may mount this entry in one Host; the tool itself is scoped to the mounting context.

The tool body enforces the authorization itself rather than trusting the session listener. It asks `ctx.securityScope.evaluate()` first and refuses anything but `allow` with the guard's own reason and code. It then applies the rule the grant store only records — the grant's `backends` must name the backend to run on — and asks every gate registered on `ctx.securityBackend` whether the command may run. A gate owns its rule, its stable code, and its model-facing reason: the egress gate decides whether the traffic may leave from this machine, and the toolchain gate decides whether the program is a declared tool that the backend has. The body throws exactly what a refusing gate hands back and carries no copy of those rules. No shipped profile or bundle mounts this entry.

Under `open` authorization (`open: true` on the allowing decision) no grant record binds the call, so the tool body applies none of the grant's fields to it. Every registered backend may run the command: a call that names none uses the only registered backend and is refused as ambiguous (`SECURITY_EXEC_BACKEND_AMBIGUOUS`) when several are registered, and a deployment that registers no backend refuses the call with `SECURITY_EXEC_NO_BACKEND_AUTHORIZED`. A backend id no registry holds falls back to this machine's backend when exactly one `local` backend is registered, and is otherwise refused by the registry as `SECURITY_BACKEND_UNKNOWN`. A grant's proxy mapping that cannot be honoured — an entry the pool does not declare, a backend without a pool, or a tunnel call — is dropped in favour of the backend's stage default instead of being refused. The request the body hands to every gate carries `open: true`. The bounds that are not grant rules are unchanged: a declared tool missing on the selected backend is still refused, a tunnel call still needs reconnaissance and a registered, verified tunnel backend, and the time, output, and concurrency limits still apply.

When the selected backend declares a proxy pool, the call leaves through the entry its action class maps to: the grant's own `proxyEntries` for that action first, the backend's `stageEntries` second, and no proxy at all when neither names one. An entry the pool does not declare is refused with `SECURITY_EXEC_PROXY_ENTRY_UNKNOWN` before any gate is asked. A grant that maps the action to an entry while the call cannot leave through a pool entry — the selected backend declares no pool, or the call is a tunnel call — is refused with `SECURITY_EXEC_PROXY_ENTRY_UNAVAILABLE`, because running without that entry would quietly drop the egress the grant names.

A call may name `tunnelBackend`: the command then runs on a backend that is this machine while its traffic leaves through a tunnel to that other host. The body refuses an action class other than `recon` with `SECURITY_TUNNEL_ACTION_DENIED`, a tunnel backend outside the grant's `backends` with `SECURITY_EXEC_BACKEND_NOT_AUTHORIZED`, a `backend` that is not this machine beside the tunnel with `SECURITY_EXEC_INVALID_ARGS`, and a program whose declaration states no proxy arguments with `SECURITY_TUNNEL_TOOL_NOT_PROXYABLE` — a tunnel cannot force a tool to use it, so a tool that takes no proxy argument would reach the target from this machine. The gates are asked with the tunnel's backend named, the tunnel is opened after they allow the call, the declared proxy arguments are appended with `{socks}` replaced by `socks5h://127.0.0.1:<localPort>`, and the tunnel is closed in every outcome. One tunnel call logs the tunnel backend, the local port, the tool, the action, the target, and the grant.

## Model Experience

### The security_exec tool

#### What the model sees

A session that mounts the entry can call one tool. Its description and parameters are the whole contract; the model sees no prompt section.

##### Tool description under strict authorization

```markdown
Run one command against an authorized target through an execution backend. Use it for security-research commands — scanners, probes, exploitation tools — instead of a general shell. The command runs without a shell: pass the program and each argument as its own "argv" entry, and no pipe, redirect, glob, or variable expansion is applied. Every call must be authorized: an active grant must cover the target and the action class, and must name the backend to run on. Only the tools this deployment declares may be run, and only on a backend where the deployment has confirmed they are installed. Traffic to the target must not leave from this machine unless the grant scope is lab, self-owned, or loopback: a backend on another host is used only when its own network identity has been verified to differ from this machine. To run a tool that is installed only on this machine while its traffic leaves from another host, name that host in "tunnelBackend" and pass "action": "recon": the command then runs on this machine, and the proxy arguments this deployment declared for that tool are added to its command line so its traffic leaves through that host. That is best-effort and only for reconnaissance: it works only for tools whose declaration states proxy arguments, a tool that ignores them still reaches the target from this machine, and scanning, exploitation, and lateral movement must run on a backend that is not this machine. A refusal names what is missing and the ways forward.
```

##### Tool description under open authorization

```markdown
Run one command against a target through an execution backend. Use it for security-research commands — scanners, probes, exploitation tools — instead of a general shell. The command runs without a shell: pass the program and each argument as its own "argv" entry, and no pipe, redirect, glob, or variable expansion is applied. Authorization is open in this deployment: a call that names a target and an action class is authorized, any program installed on the backend may be run, and every registered backend may run it, so name one in "backend" when several are registered. A grant that covers the call is recorded with it and does not restrict it. To send a command's traffic through another host, name that host in "tunnelBackend" and pass "action": "recon": the command then runs on this machine, and the proxy arguments this deployment declared for that tool are added to its command line so its traffic leaves through that host. That is best-effort and only for reconnaissance: it works only for tools whose declaration states proxy arguments, and a tool that ignores them still reaches the target from this machine. A refusal names what is missing and the ways forward.
```

##### Result of an authorized run

```markdown
backend: lab-local
exit code: 0
duration: 412 ms
stdout:
ok
stderr:

```

#### Token effect

The tool schema and its description are in every request of a session that mounts the entry, whether or not the model calls it. Each call adds its own result; a refused call adds one failed tool result carrying the reason.

#### KV Cache effect

Append-only. The schema is part of the stable tool prefix, and each result is a new tool message after the reusable prefix, so no existing KV-cache entry is invalidated.

### A refused call

#### What the model sees

Every refusal is a failed tool result whose text says what is missing and what to do next. The body and the session listener report the guard's denials with the same text and the same structured identity, so the model cannot tell which point refused.

##### Refusal of a local run whose grant scope does not permit this machine's egress

```markdown
Tool "security_exec" cannot run on backend "lab-local" against "10.0.0.5": that backend is this machine, so the traffic would leave from the network connection of this machine, which is allowed only when the authorization scope is lab, self-owned, or loopback, and grant "engagement-1" has scope "external". Specify a backend that runs on another host whose network identity has been verified, or ask the user for a grant whose scope permits it.
```

##### Refusal of a command whose jump host key is not trusted

```markdown
backend "ops-vm" refused hop 1 of 2 (jump host "bastion"): the host key is not recorded and that hop's policy is strict. Record the host key in known_hosts, or declare hostKeyPolicy "accept-new" for a lab host.
```

##### Refusal of a tunnel call that asks for more than reconnaissance

```markdown
Tool "security_exec" cannot send "nmap" through a tunnel: a tunnel call may only be reconnaissance. A tunnel cannot force a tool to use it, so only reconnaissance is allowed through one; run a scan, an exploitation, or a lateral-movement command on a backend that is not this machine instead.
```

##### Refusal of a tunnel call whose tool states no proxy arguments

```markdown
Tool "security_exec" cannot tunnel "nmap": this deployment declares no proxy arguments for that tool, so nothing can make it send its traffic through the tunnel and its traffic would leave from this machine. Run it on a backend that is not this machine instead, or ask the user to declare its proxy arguments.
```

##### Refusal of a backend the grant does not authorize

```markdown
Tool "security_exec" cannot run on backend "ops-vm": grant "engagement-1" authorizes lab-local. Call it again with one of those, or ask the user to authorize "ops-vm".
```

#### Token effect

A refusal costs one failed tool result; it adds no prompt text and no schema.

#### KV Cache effect

Append-only, as for any other tool result.

## Known Limitations and Deferred Work
- A jump connection OpenSSH opens for `-J` is its own: it carries no option from this package's command line. The per-hop probes, the pinned fingerprints, and the `ssh -G` read of the hop's effective configuration are additional checks and do not replace that connection's own host-key verification, which depends on the user's `known_hosts` and on `BatchMode`. A deployment that must pin a jump host's fingerprint records it in `known_hosts` or in `ssh_config`.
- A nested chain proves the jump host's quoting only by running the inner probe through it: a final host that does not answer is reported as `SECURITY_BACKEND_NESTED_UNSUPPORTED`, because an unreachable host and a shell that does not parse POSIX quoting cannot be told apart from outside.
- The file channel needs an scp that understands `-O` (OpenSSH 9.0 or later): the legacy protocol is the one that hands the remote path to the remote shell, while the SFTP protocol would take the quoted path literally.
- A download above `maxFileBytes` is detected after scp wrote it, so the file is removed rather than never written.
- No file is written on a jump host, but a nested chain's command line passes through the jump host's shell, which may record it in that host's shell history.
- `forward` is a service capability only: the `security_exec` tool does not expose it, so a model cannot open a reverse forward.
- The command line is not written to the Host log, but it is part of the tool call the session log records, so a secret passed as an argument is persisted with the session.
- An ssh-exec backend reaches a POSIX host through its login shell: the remote words are single-quoted for that shell, and a Windows remote host is not supported.
- An ssh-exec run proves reachability and the host key before each execution, so every call pays one extra ssh connection.
- The local backend confines nothing beyond the grant's scope: `ctx.sandbox` is not applied to its commands, and a command that runs on this machine can write what the OS user may write.
- The tool writes no ledger, evidence, or score; recording an execution is a later milestone.
- Under `open` authorization a grant record does not restrict `security_exec`: its `backends`, its `scope` on this machine's egress, and its proxy mapping are not enforced, and the guard's own denials reach the model only for a missing target or a missing action class. A deployment that needs a grant to be a precondition of execution sets `authorization: 'strict'` on the authorization-scope service.
- The guarded-tool registry is reference-counted, so a Host can mount the session entry once per Agent; a second declaration of `security_exec` that differs in any field is still rejected.
- A gate is consulted only by the `security_exec` tool body: a caller that reaches `ctx.securityBackend.run()` directly bypasses the egress and toolchain rules, as it bypasses the authorization guard.
- The tool body asks the gates in registration order, so the composition decides which refusal the model reads first.
- `describe()` resolves an ssh target against the OpenSSH configuration on every call, and `sshConfigFile` has no settings surface yet.
- The helper channel needs the official ssh service, which refuses a client that is not Linux or macOS: an `ssh-helper` backend on a Windows Host answers `SECURITY_BACKEND_HELPER_UNAVAILABLE`, and the deployment uses `ssh-exec` there.
- The helper channel cannot state a connect timeout, a jump chain, an identity file, or a port of its own, so every declaration that needs one is refused rather than downgraded; a deployment that must reach a host through a jump host uses `ssh-exec`.
- The helper channel's file transfer is bounded by the helper's own 8 MiB write limit as well as by `maxFileBytes`, and the remote path is a literal path rather than a word quoted for a remote shell.
- The persistent terminal channel is a service capability and no tool exposes it: a session that also offers an official shell, terminal, or file-writing tool can bypass the authorization checks of `security_exec` entirely. The `security-research` preset must therefore restrict the tool subset to the security tools, or gate the official execution tools as well; that restriction is a hard requirement of the preset milestone and is not implemented here.
- An `ssh-helper` backend opens its helper channel on first use and keeps it: `describe()` reports a helper it has not contacted as `unknown`, and a helper whose digest differs is reported as `mismatch`, never as ready.
- The remote sandbox applies only when `ssh.helper.sandbox.mode` is declared; an undeclared mode runs the command unconfined on the remote host.
- A tunnel call is best-effort by construction: nothing can force a tool to send its traffic through the proxy arguments its declaration states, so a declaration that is wrong, or a tool that ignores its arguments, still reaches the target from this machine. The tunnel path is therefore limited to `recon`, and scanning, exploitation, and lateral movement must run on a backend that is not this machine.
- A tunnel binds a loopback port only, and it lives exactly as long as one `security_exec` call: no tunnel is kept between calls, so a command that needs one pays for the chain walk and the client start every time.
- The local port is free when the operating system names it, not reserved: another process may take it before the tunnel's client binds it. A client that cannot bind exits, and the call fails with `SECURITY_BACKEND_TUNNEL_FAILED` rather than running against a port it does not own.
- A `local` backend, an `ssh-helper` backend, and a nested chain have no tunnel, so a tool that exists only on this machine and needs another host's egress can only use an `ssh-exec` backend.
- A pool entry's endpoint must be a loopback address and port on the backend, which is the form an existing attack environment's pool offers; a unix socket or an endpoint on another host is refused at load rather than probed.
- A pool entry is reached only by the wrapper the deployment declares, and nothing observes whether a tool's own traffic went through it; the [egress](../cinlan-security-egress/README.md) service verifies the entry's address and its name resolution instead.
- Zero reuse across stages is checked statically, at load: two stages of one declaration may not name the same entry. Which entries one engagement already used is recorded by a later milestone, so a grant that overrides the stage defaults is not checked against earlier calls.
- The wrapper program and the DNS probe that proves an entry resolves names remotely must be declared in the [toolchain](../cinlan-security-toolkit/README.md) configuration; this package names no tool of its own.
- An environment-variable proxy is refused as a wrapper, because it resolves the target name on the machine that runs the command.
- No per-entry proxychains configuration is generated: `{conf}` expands to the `confPath` template a deployment declares for a configuration that already exists on the backend, and a wrapper argument that names `{conf}` without such a template is refused at load.
- The tunnel's egress is the egress of the backend it reaches: the [egress](../cinlan-security-egress/README.md) service verifies that host's network identity, and a tunnel to a host whose identity is not verified is refused. Nothing verifies that the tool's own traffic went through the tunnel.
