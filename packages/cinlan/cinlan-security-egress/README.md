---
description: "Egress policy for security research: the host-direct and backend-direct rules behind ctx.securityEgress, the per-backend verification it caches, and the gate the security_exec tool consults."
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-egress

English | [中文](README.zh.md)

## Summary
Use this package to keep security-research traffic from leaving this machine's own network connection. The Host service owns one invariant: a target's traffic may leave from this machine only when the authorization scope permits it, and a backend on another host may be used only when its own network identity has been verified to differ from this machine's. A command that runs here while its traffic leaves through a dynamic-forward tunnel is held to the same rule about the host the tunnel reaches, and a command that leaves through one entry of a backend's proxy pool is verified at that entry: its address must differ from this machine's and from the backend's own, and the name it resolves must be proved to resolve through the entry. It registers no tool and no listener of its own; it registers one gate on `ctx.securityBackend`, which the `security_exec` tool body consults before it runs anything.

## Table of Contents
- [Use this package](#use-this-package)
- [Verification](#verification)
- [Decisions](#decisions)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
Mount the Host service wherever the security-research composition lives. It injects `subprocess` and `securityBackend`; a composition that mounts it without the backend registry fails to load.
| Method | Returns | Purpose |
|---|---|---|
| `verify(backendId, { force?, signal?, proxyEntryId? })` | `EgressVerification` | Reads the addresses this machine and one backend — or one of its pool entries — leave from, compares them, and caches the hashed result |
| `describe(backendId)` | `EgressVerification` | Answers the cached record, or an `unknown` record for a backend that was never verified |
| `invalidate(backendId)` | `void` | Drops one backend's record and every pool entry's, so the next decision probes again |
| `authorize(request)` | `SecurityExecGateDecision` | The gate `security_exec` consults: `allow`, or `deny` with a `SecurityEgressError` |

Every refusal is a `SecurityEgressError` with one of the stable codes `SECURITY_EGRESS_INVALID_CONFIG`, `SECURITY_EGRESS_HOST_DIRECT_DENIED`, `SECURITY_EGRESS_NEED_CONFIG`, `SECURITY_EGRESS_UNVERIFIED`, `SECURITY_EGRESS_MISMATCH`, and `SECURITY_EGRESS_DNS_NOT_REMOTE`.
### Deployment knobs
| Field | Default | Meaning |
|---|---|---|
| `egressProbeUrls` | `[]` | Endpoints that answer with the address the asking machine leaves from; empty means no backend can be verified |
| `probeCommand` | `{ program: 'node', args: ['-e', <fetch script>] }` | Command that reads one machine's egress address; the endpoint is appended as its last argument |
| `verifyTtlMs` | `300000` | Milliseconds a verification stays fresh |
| `verifyTimeoutMs` | `15000` | Milliseconds one probe may take |
| `graceMs` | `2000` | Milliseconds the subprocess provider may spend terminating a probe |
| `egressDnsProbe` | none | `{ name, argv }` that resolves one name; the literal word `{name}` in `argv` is replaced by `name`. Without it no pool entry can prove remote name resolution |

<a id="verification"></a>
## Verification
A backend that is this machine is `host-direct` and is never probed: the grant scope governs it. Any other backend is `backend-direct`, and one verification reads two address sets — the addresses this machine leaves from, through the subprocess seam, and the addresses that backend leaves from, by running the same probe command on it through `ctx.securityBackend.run()`. Both sides must answer every configured endpoint with exactly one IP address; one endpoint that does not answer makes the whole read unreadable. The addresses are compared while they are held and are never kept: a record, a log line, and a refusal carry only the first 12 hexadecimal characters of each address's SHA-256 digest.
### Statuses
| Status | Meaning |
|---|---|
| `verified` | Every backend address differs from every address this machine uses |
| `mismatch` | At least one backend address equals one of this machine's |
| `unknown` | A probe could not be read, so nothing is proved |
| `need-config` | No endpoint is configured, so nothing can be proved |
| `not-applicable` | The backend is this machine |

A record stays fresh for `verifyTtlMs`; a decision after that re-verifies, and `invalidate()` re-verifies at the next decision. Concurrent decisions on one backend share a single verification.
### Pool entries
A verification that names `proxyEntryId` describes that entry of the backend's declared proxy pool and carries the mode `backend-proxy`. It reads three address sets: this machine's, the backend's own, and the entry's, the last by running the same probe command on the backend with `proxyEntryId` so `run()` wraps it in the pool's wrapper. The entry is `verified` only when none of its addresses is one this machine uses and none is one the backend itself leaves from; an entry that shares an address with either is a `mismatch`, an entry whose read fails is `unknown`, and an entry with no configured endpoint is `need-config`.

A verified entry is then read for name resolution. `egressDnsProbe` is run twice on the backend — through the entry and directly — and the answers are compared: an answer through the entry that differs from the direct answer, or that arrives while the direct read answers nothing, is `remote`; the same answer both ways is `local`, because nothing then proves where the name was resolved; an unreadable read through the entry is `unknown`; and a deployment without `egressDnsProbe` reports `not-configured`. Records and in-flight verifications are kept per backend and entry, and `invalidate(backendId)` drops every entry of that backend with its own record.

<a id="decisions"></a>
## Decisions
The gate is asked in the operation that executes, before `ctx.securityBackend.run()`. A `host-direct` backend is allowed only when the grant's `scope` is `lab`, `self-owned`, or `loopback`; every other scope is refused with `SECURITY_EGRESS_HOST_DIRECT_DENIED`. A `backend-direct` backend must be `verified`: `mismatch`, `unknown`, and `need-config` are refused for all four action classes, because a probe that could not be read proves nothing. This package is the only place the host-direct rule is implemented; the `security_exec` tool body carries no copy of it. Every decision is one Host log line naming the backend, the action, the target, the grant, the mode, the status, and the hashes.

A request that carries `open: true` — a call allowed under `open` authorization, which no grant record binds — is allowed on this machine whatever the scope of a grant that covers it. The mark relaxes the host-direct rule only: a backend on another host, a tunnel backend, and a pool entry must still be verified.

A call that names `proxyEntryId` leaves through that pool entry, not from this machine's own connection, so the grant scope does not govern it. The entry's record must be `verified` and its DNS state must be `remote`; `mismatch`, `unknown`, and `need-config` are refused with the codes above, and a verified entry whose DNS state is `local`, `unknown`, or `not-configured` is refused with `SECURITY_EGRESS_DNS_NOT_REMOTE`.

A call that names `tunnelBackendId` runs on this machine but leaves through a tunnel to that backend, so the grant scope does not govern it: what decides is that backend's own verification. Its record must be `verified`; `mismatch`, `unknown`, `need-config`, and the `not-applicable` record of a backend that is this machine are refused with `SECURITY_EGRESS_MISMATCH`, `SECURITY_EGRESS_UNVERIFIED`, and `SECURITY_EGRESS_NEED_CONFIG`. The decision's mode is `host-tunnel`; no cached record carries that mode, because a record describes one backend.

## Model Experience

### A refused security_exec call

#### What the model sees

This package adds no tool, schema, or prompt section. A model sees it only when `security_exec` refuses a call: the refusal is the failed tool result's text, which names what is missing and what to do next.

##### Refusal of a backend that leaves from an address this machine also uses

```markdown
Tool "security_exec" cannot run on backend "ops-vm" against "10.0.0.5": the backend leaves from an address this machine also uses, so the traffic may leave from the network connection of this machine. Do not retry; ask the user to check the network route of that backend.
```

##### Refusal of a tunnel whose backend leaves from an address this machine also uses

```markdown
Tool "security_exec" cannot tunnel through backend "ops-vm": the backend leaves from an address this machine also uses, so the traffic may leave from the network connection of this machine. Do not retry; ask the user to check the network route of that backend.
```

##### Refusal of a pool entry whose name resolution is not proved to be remote

```markdown
Tool "security_exec" cannot run on backend "ops-vm" through pool entry "resi-1" against "10.0.0.5": the name of the DNS probe resolved the same way with and without that entry, so nothing proves the target name is resolved through it. Do not retry; ask the user to configure the egress DNS probe and to check that the entry resolves names remotely.
```

##### Refusal of a local run whose grant scope does not permit this machine's egress

```markdown
Tool "security_exec" cannot run on backend "lab-local" against "10.0.0.5": that backend is this machine, so the traffic would leave from the network connection of this machine, which is allowed only when the authorization scope is lab, self-owned, or loopback, and grant "engagement-1" has scope "external". Specify a backend that runs on another host whose network identity has been verified, or ask the user for a grant whose scope permits it.
```

#### Token effect

Zero tokens until the model calls `security_exec`. Each refusal adds one failed tool result to that session's history.

#### KV Cache effect

Append-only; the refusal is a new tool result after the reusable request prefix and invalidates no existing KV-cache entry.

## Known Limitations and Deferred Work
- A verification proves that the backend's probe answers differ from this machine's; it does not observe the route a later command takes, so a backend that changes route between verifications is seen only after `verifyTtlMs` or an explicit `invalidate()`.
- The probe runs one command per endpoint per machine, so a deployment without Node on a backend must configure `probeCommand` with a client that host has.
- A pool entry is verified by the addresses its probe answers and by one DNS read; nothing observes the route a later command takes, so a tool that ignores the wrapper still reaches the target from the backend itself.
- The DNS read proves that one name resolves differently through the entry, so the name `egressDnsProbe` resolves must be one that discriminates: a name that resolves only on the proxy side, or whose answers necessarily differ with and without the entry. A name that resolves the same way both ways proves nothing and is refused with `SECURITY_EGRESS_DNS_NOT_REMOTE`. This is deliberate: the check fails closed rather than accept a name that cannot tell remote resolution from local resolution.
- `egressDnsProbe` and the pool's wrapper program must be declared in the [toolchain](../cinlan-security-toolkit/README.md) configuration; this package names no tool of its own.
- An environment-variable proxy is not a pool entry: the wrapper a backend declares may not set one, and this package verifies only what the wrapper's own command line reaches.
- The stage-to-entry mapping of a grant and of a backend is checked for reuse at load; which entries one engagement already used is recorded by a later milestone, so nothing here refuses a call for reusing an entry across stages.
- A tunnel decision verifies the host the tunnel reaches, not the route the command's own traffic takes: nothing observes whether a tool sent its traffic through the tunnel, which is why the tunnel path is limited to reconnaissance.
- The addresses are compared, not geolocated: a backend that shares this machine's address is refused even when the operator intends it.
- A refusal is not persisted anywhere; recording an egress decision is a later milestone.
