# Security research egress policy

English | [中文](security-egress.zh.md)

One Host service keeps a security-research target's traffic from leaving this machine's own network connection. It adds no tool, schema, prompt section, or session event; a refused call becomes an ordinary failed tool result.

## Verification

[`clh-cinlan-security-egress`](../../packages/cinlan/cinlan-security-egress/README.md) owns `ctx.securityEgress`. A backend that is this machine is `host-direct` and is never probed. Any other backend is `backend-direct`: one verification reads the addresses this machine leaves from through the subprocess seam and the addresses that backend leaves from by running the same probe command on it, compares them while they are held, and keeps only the first 12 hexadecimal characters of each address's SHA-256 digest. Both sides must answer every configured endpoint; one endpoint that does not answer makes the whole read `unknown`. A record is `verified`, `mismatch`, `unknown`, `need-config`, or `not-applicable`, stays fresh for `verifyTtlMs`, and is re-verified afterwards or after `invalidate()`.

A verification that names one entry of a backend's proxy pool is `backend-proxy`: it reads this machine's addresses, the backend's own, and the entry's — the last through the pool's wrapper — and the entry is `verified` only when its addresses differ from both. A verified entry is then read for name resolution: the configured DNS probe runs through the entry and directly, and only an answer that differs from the direct one, or that arrives while the direct read answers nothing, is `remote`. The name it resolves must therefore discriminate — one that resolves only on the proxy side, or whose answers necessarily differ — because a name that resolves the same way both ways is refused rather than trusted. Records and in-flight verifications are kept per backend and entry.

## Decisions

The service registers one gate on `ctx.securityBackend`, which the `security_exec` tool body consults before it runs anything. A `host-direct` backend is allowed only when the grant's scope is `lab`, `self-owned`, or `loopback`; this package is the only place that rule is implemented. A `backend-direct` backend must be `verified`: `mismatch`, `unknown`, and `need-config` are refused for all four action classes, because a probe that could not be read proves nothing. A call that names `proxyEntryId` leaves through that pool entry, so the grant scope does not govern it: the entry must be `verified` and its DNS state must be `remote`, and every other state is refused — a verified entry whose name resolution is not proved remote with `SECURITY_EGRESS_DNS_NOT_REMOTE`. A call that names `tunnelBackendId` runs on this machine and leaves through a tunnel to that backend, so the grant scope does not govern it: that backend's own record must be `verified`, and every other status is refused the same way. A request that carries `open: true` is allowed on this machine whatever the scope of a grant that covers it; the mark relaxes that one rule only, and a backend on another host, a tunnel backend, and a pool entry must still be verified. Every decision is one Host log line carrying the backend, the action, the target, the grant, the mode, the status, and the hashes — never an address.

The verification, mode, and status types are documented with the service methods in the package README.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
