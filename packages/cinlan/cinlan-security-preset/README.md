---
description: "Preset-scoped tool-subset guard for the security-research presets: the deny list that removes a tool from the catalog and the fail-closed allowlist guard every Agent composed from a preset."
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-preset

English | [中文](README.zh.md)

## Summary
Use this package to keep a security-research Agent inside the tools its role may call. Mounted as a row of an Agent Preset, it installs two layers in the preset's scope: a deny list that removes the named tools from the catalog and the system prompt, and a guard that refuses at execution every call outside an allowlist. The guard runs after every `tools/pre-execute` listener, so nothing later can overturn it, and a tool registered in an Agent's own scope still fails.
## Table of Contents
- [Use this package](#use-this-package)
- [The two layers](#the-two-layers)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
Mount `@cinlan/clh-cinlan-security-preset` as a row of the preset whose Agents it should govern, and nowhere else. It is a function plugin that injects `tools`; every registration is disposed with the preset row.

```yaml
- id: security-preset-guard
  name: '@cinlan/clh-cinlan-security-preset'
  config:
    allowedTools:
      - security_exec
      - read
    denyTools:
      - bash
      - write
```

| Field | Default | Meaning |
|---|---|---|
| `denyTools` | every shipped tool a security-research role must not call | Names removed from the catalog of every Agent of the preset |
| `allowedTools` | the security tools, the read-only research tools, and the orchestration tools | The only names the guard admits; an empty list admits nothing |
| `allowPresent` | `false` | Whether `present` joins the allowlist |

Both lists are validated when the row loads: an empty or repeated name, and the reserved PTC program entry in either list, fail the mount. A name both lists hold stays denied, and `allowedTools` naming `present` while `allowPresent` is off fails the mount. The exported `DEFAULT_DENY_TOOLS` and `DEFAULT_ALLOWED_TOOLS` are the resolved defaults, so a test can compare a preset file against them.

<a id="the-two-layers"></a>
## The two layers
The deny list feeds `ctx.tools.restrict({ deny })`. A restriction masks inherited tools, and a row of the preset itself is inherited by the Agents composed from it, so a denied name leaves the tool catalog and the system prompt of every one of them — whether the Host plane or the preset offers it.

The allowlist feeds `ctx.tools.guard()`. A guard is evaluated after every `tools/pre-execute` listener and before the tool body, and it has no allow result, so a listener cannot turn a denial back into permission. It also covers the registrations no restriction masks: a tool an Agent's own setup context registers under a denied or unlisted name stays visible in the catalog and fails at the call.

Both layers live in the scope they were registered in. A parent Agent's registrations do not reach a child Agent, so every preset of a role carries this row itself, and a session that mounts no preset is untouched.

## Model Experience

### Denied tool call

#### What the model sees

A call the role may not make fails before its body runs, and the result content is the reason below. The tool's schema is absent from the catalog for a denied name and present for an unlisted one, so the model sees the unlisted name and learns from this result that it is unavailable.

##### Denial reason for a tool outside the role's allowlist

```markdown
Tool "bash" is not available to this security-research role. This role may call only: read, security_exec. Run a command against an authorized target with security_exec; for anything else, report the limitation instead of retrying.
```

#### Token effect

Zero tokens until the model calls a tool the guard refuses. Each denial adds one failed tool result to that session's history; removing the denied tools from the catalog removes their schemas from every request of the preset's Agents.

#### KV Cache effect

Prefix-stable while the preset's rows are unchanged: the catalog and the system prompt of an Agent composed from the preset stay the same across requests. A denial is appended after the reusable prefix and invalidates no cached entry.

## Known Limitations and Deferred Work
- **Presets are not security sandboxes** — the registry that composes a preset documents this, and this row is no exception: it narrows what a model can call, not what code in the process can reach. The execution boundary of a security-research session stays `security_exec` and its authorization, egress, and toolchain gates.
- **`run_code` cannot be restricted** — `ctx.tools.restrict()` refuses the reserved PTC program entry, so the deny list omits it and the guard refuses it through the allowlist. A preset must mount no PTC root, or the program entry would reach the model with every tool the root binds.
- **`present` is denied by default** — it declares any existing file as a deliverable, which would write a private file of this machine into the Session log. `allowPresent: true` admits it; a report path stays a tool result the panel renders.
- **A parent's restrictions do not reach a child** — a child Agent mounts its own preset, so every role preset carries the seven `/session` entries and this row itself.
- **The concurrency gate is not here** — the subagent registry is a Host service, so the limit of three active children lives in the `subagent` row override of `@cinlan/cinlan-security-bundle`, and a profile that stacks that bundle runs every subagent tree under it.
- **A third-party tool name stays in the catalog** — the deny list holds the names the shipped compositions register. A tool an optional bundle or a deployment plugin registers under another name keeps its schema and fails at the guard instead of leaving the catalog.
- **A call without an Agent is not guarded** — guards are read along the Agent's scope chain, so a standalone `ctx.tools.execute()` outside an Agent is unaffected. Every model call runs inside an Agent.
