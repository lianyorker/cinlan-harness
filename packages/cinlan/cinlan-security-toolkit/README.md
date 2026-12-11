---
description: "Security research toolchain: the declared tool manifest behind ctx.securityToolkit, its per-backend capability probe and preflight report, and the gate the security_exec tool consults."
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-toolkit

English | [中文](README.zh.md)

## Summary
Use this package to keep `security_exec` inside the tools a deployment declared and to know what each backend actually has installed. The Host service owns the declared tool manifest, probes every backend for those tools, and reports one preflight status per backend. It installs and repairs nothing: it reports. It registers no tool and no listener of its own; it registers one gate on `ctx.securityBackend`, which the `security_exec` tool body consults before it runs anything.

## Table of Contents
- [Use this package](#use-this-package)
- [Probing](#probing)
- [Preflight](#preflight)
- [Decisions](#decisions)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
Mount the Host service wherever the security-research composition lives. It injects `securityBackend` and `securityEgress`; a composition that mounts it without both fails to load.
| Method | Returns | Purpose |
|---|---|---|
| `probe(backendId, { force?, signal? })` | `BackendToolchain` | Probes one backend for every declared tool and caches the findings |
| `describe(backendId)` | `BackendToolchain \| undefined` | Answers the cached findings, or `undefined` for a backend that was never probed |
| `invalidate(backendId)` | `void` | Drops one backend's findings, so the next decision probes again |
| `preflight(backendId, { force?, signal? })` | `PreflightReport` | Reports connectivity, host key, jump chain, per-hop trust, egress identity, the proxy pool the backend declares, toolchain, and resources as one status |
| `authorize(request)` | `SecurityExecGateDecision` | The gate `security_exec` consults: `allow`, or `deny` with a `SecurityToolkitError` |

Every refusal is a `SecurityToolkitError` with one of the stable codes `SECURITY_TOOLKIT_INVALID_CONFIG`, `SECURITY_TOOL_NOT_DECLARED`, `SECURITY_TOOL_MISSING`, and `SECURITY_TOOL_UNKNOWN`.
### Deployment knobs
| Field | Default | Meaning |
|---|---|---|
| `tools` | `[]` | The declared tools; nothing is declared by default |
| `probeTtlMs` | `600000` | Milliseconds a probe's findings stay fresh |
| `probeTimeoutMs` | `15000` | Milliseconds one probe command may take |

### Declared tools
One declaration is `{ name, probeArgv, versionArgv?, requiredFor, proxyArgs? }`. `probeArgv` proves the tool is usable on a backend: exit zero means present, any other exit means missing. The literal word `{locator}` in it is replaced by `where.exe` on Windows and `which` on POSIX. `versionArgv`, when declared, must also answer: a tool whose version cannot be read is `unknown`, never present. `requiredFor` lists the action classes the tool serves and is used only to name an equivalent tool. A name may be declared once; a second declaration of one name fails the service at load.

`proxyArgs` lists the words a tunnel call appends to a command that runs on this machine: the literal word `{socks}` inside a word is replaced by the tunnel's SOCKS endpoint, every other word is passed as it stands, and no shell interprets any of them. At least one word must hold `{socks}`, otherwise the declaration fails the service at load, because a declaration that cannot carry the endpoint would let a tunnel call run with no proxy at all. Declaring `proxyArgs` asserts that the tool sends its traffic through the proxy they name; nothing can enforce that assertion.

<a id="probing"></a>
## Probing
One probe runs every declared tool's command on one backend through `ctx.securityBackend.run()`. A backend on this machine runs the locator of this machine's platform; a backend on another host, whose platform no declaration states, runs both platform forms. A tool is `present` when any form exits zero, `missing` when every form ran and exited non-zero, and `unknown` when a form could not be read — a command that cannot start, times out, is refused by a busy backend, or ends by a signal. Findings are cached per backend for `probeTtlMs`; concurrent decisions on one backend share a single probe.

<a id="preflight"></a>
## Preflight
One report per backend carries eight items — connectivity, host key, jump chain, per-hop trust, egress identity, proxy pool, toolchain, resources — each `ok`, `need-config`, `blocked`, or `unknown`. The proxy-pool item reads the backend's declared pool: a backend that declares none is `ok`, and a backend that declares one is `ok` only when its wrapper program — and the egress DNS probe's program, when one is configured — is a declared tool that is `present` on that backend. A program that is not declared is `need-config`, one that is declared but `missing` is `blocked`, and one whose presence could not be read is `unknown`. The jump-chain item reads the backend's resolved hops: a backend reached directly is `ok`, a chain whose hop could not be walked is `blocked`, and a nested chain reports that the command and its output pass through the jump host's shell. The hop-trust item is `ok` only when every hop completed a connection with an accepted host key. The overall status is the worst item: `blocked`, then `need-config`, then `unknown`, then `ok`. An item that could not be read is `unknown` and never `ok`: a deployment without a declared tool has nothing to run, so connectivity, host key, and resources read `unknown` and the toolchain reads `need-config`. The egress item reads the egress service's own verification. Preflight installs, repairs, and configures nothing.

<a id="decisions"></a>
## Decisions
The gate is asked in the operation that executes, before `ctx.securityBackend.run()`. The command's first `argv` entry must equal a declared tool name, otherwise the call is refused with `SECURITY_TOOL_NOT_DECLARED` and the reason lists the declared tools. A declared tool must be `present` on the selected backend; `missing` and `unknown` are refused. A refusal names three ways forward: install the tool on that backend, call again with a backend where the tool is present — the service probes the other registered backends to answer that — or use another declared tool that covers the same action class and is present there. Every decision is one Host log line naming the backend, the action, the target, the grant, the tool, the state, and the version.

Under `open` authorization the request carries `open: true`, and the manifest stops being a whitelist: a program it does not declare is allowed without a presence check, because no grant record binds that call. A declared tool keeps the presence check in both modes, so a declared tool that is `missing` or `unknown` on the backend is refused with the same reason. The preflight has no request to read, so it asks the authorization service for the mode: when the service reports `open`, the toolchain item is `ok` for a missing declared tool and names the tool in its detail, and for an empty manifest as well, because neither stops the backend from running commands. A tool whose presence could not be read stays `unknown`, and with no declared tool connectivity, host key, and resources stay `unknown` too, because nothing was run. A composition without the authorization service keeps the strict reading.

A command that leaves through one entry of a backend's proxy pool is wrapped by the backend service, and this gate still reads the command's own first `argv` entry: the wrapper's presence is the proxy-pool preflight item's and the egress service's business, not a second whitelist.

The service also registers one proxy policy on `ctx.securityBackend`, which answers the `proxyArgs` one declared tool states; a tool that states none, and a program no declaration names, answer `undefined`. The `security_exec` tool body asks it before it opens a tunnel, so a tunnel call for a tool without proxy arguments is refused in the operation that would have run it.

## Model Experience

### A refused security_exec call

#### What the model sees

This package adds no tool, schema, or prompt section. A model sees it only when `security_exec` refuses a call: the refusal is the failed tool result's text, which names the three ways forward.

##### Refusal of a tool the selected backend does not have

```markdown
Tool "security_exec" cannot run "nmap" on backend "ops-vm": that tool is not installed there. Three ways forward: (1) ask the user to install "nmap" on backend "ops-vm"; (2) call it again with "backend" set to one where "nmap" is present: lab-local; (3) use another declared tool that covers the "scan" action and is present on "ops-vm": masscan.
```

##### Refusal of a program this deployment does not declare

```markdown
Tool "security_exec" cannot run "curl": only the tools this deployment declares may be run, and "curl" is not one of them. Declared tools: nmap, masscan. Call it again with one of those, or ask the user to declare "curl" in the security toolchain configuration.
```

#### Token effect

Zero tokens until the model calls `security_exec`. Each refusal adds one failed tool result to that session's history; the refusal names at most the other backends and the equivalent tools, never an address or a credential.

#### KV Cache effect

Append-only; the refusal is a new tool result after the reusable request prefix and invalidates no existing KV-cache entry.

## Known Limitations and Deferred Work
- Findings are cached for `probeTtlMs`, so a tool installed after a probe is seen only once that budget ends or the backend is invalidated with `invalidate()`.
- A declared tool name must equal the command's first `argv` entry exactly: an absolute path or a name with an executable suffix is refused rather than matched.
- A refusal probes the other registered backends to name an alternative, so the first refusal after a change can cost one probe per backend.
- No backend declaration states a platform, so a backend on another host always runs both locator forms.

- Under `open` authorization an undeclared program runs without a presence check, so nothing here states whether it is installed; the command itself fails when it is not.
- The service reports only: it never installs a missing tool, never changes a backend's configuration, and never repairs a refused host key.
- A `proxyArgs` declaration is an assertion this package cannot check: it names the arguments a tool is given, not a proof that the tool routes its traffic through them. A declaration that is wrong leaves a tunnel call's traffic leaving from this machine, which is the residual risk of the tunnel path.
- A tool's `proxyArgs` are appended after the command the model wrote; a tool that also takes a proxy from its environment or its own configuration file is not covered by the declaration.
