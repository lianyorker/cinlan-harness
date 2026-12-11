# Security research toolchain

English | [中文](security-toolkit.zh.md)

One Host service keeps `security_exec` inside the tools a deployment declared and reports what each backend actually has installed. It installs and repairs nothing, and it adds no tool, schema, prompt section, or session event.

## Probe and preflight

[`clh-cinlan-security-toolkit`](../../packages/cinlan/cinlan-security-toolkit/README.md) owns `ctx.securityToolkit` and the declared tool manifest. One probe runs every declared tool's command on one backend: a tool is `present` when a command exits zero, `missing` when every command ran and exited non-zero, and `unknown` when a command could not be read — and a declared version command that cannot be read makes the tool `unknown` rather than present. Findings are cached per backend for `probeTtlMs`. `preflight()` folds connectivity, host key, egress identity, the proxy pool a backend declares, toolchain, and resources into one status per backend, where an item that could not be read is `unknown` and never `ok`. The proxy-pool item is `ok` only when the pool's wrapper program — and the egress DNS probe's program, when one is configured — is a declared tool that is present on that backend. When the [authorization scope](security-scope.md) service reports `open`, the toolchain item is `ok` for a missing declared tool — which it names — and for an empty manifest, because neither stops the backend from running commands; an unreadable tool stays `unknown`.

## Decisions

The service registers one gate on `ctx.securityBackend`, which the `security_exec` tool body consults before it runs anything. The command's first `argv` entry must equal a declared tool name, and that tool must be `present` on the selected backend; `missing` and `unknown` are refused. A refusal names three ways forward: install the tool there, run it on a backend where it is present — the service probes the other registered backends to answer that — or use another declared tool that covers the same action class and is present there. The service also registers one proxy policy, which answers the `proxyArgs` a declared tool states for a command that runs here while its traffic leaves through a tunnel; a tool that states none answers nothing, so such a tunnel call is refused. When the request carries `open: true`, a program the manifest does not declare is allowed without a presence check, because no grant record binds that call; a declared tool keeps the presence check in both modes.

The manifest, finding, and preflight types are documented with the service methods in the package README.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
