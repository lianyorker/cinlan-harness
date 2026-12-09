---
description: "The six security-research Agent presets: what each one composes, the tool-subset guard they carry, and the concurrency gate of the bundle that declares them."
kind: "subsystem-reference"
---

# Security research presets

English | [中文](security-preset.zh.md)

## Summary

One commander preset and five role presets, declared by `@cinlan/cinlan-security-bundle` in `presets/security-research.patch.yml`. Each preset composes the seven security `/session` entries, the read-only research tools, the orchestration tools, the tool-subset guard, and the role's persona. Only the commander can delegate, and only to the five roles.

## The presets

| Preset | Role | Delegates |
|---|---|---|
| `security-research` | Commander: authorization check, dispatch, acceptance, closing report | To the five roles below |
| `security-recon` | Reconnaissance and asset mapping | No |
| `security-assess` | Attack-surface assessment | No |
| `security-vuln` | Vulnerability verification | No |
| `security-exploit` | Exploitation and privilege gain | No |
| `security-internal` | Internal lateral movement | No |

Every preset carries the same rows, because a registration made in a parent Agent's setup context does not reach a child Agent: the seven `/session` entries of the scope, backend, ledger, finding, evidence, score, and POC packages; `tool-fs` with only `read`; `tool-fs-search`; `tool-web`; `tool-todo`; `tool-subagent-control`; `@cinlan/clh-cinlan-security-preset`; and `@cinlan/clh-persona`. The commander additionally mounts `tool-subagent` with `allowedAgentPresets` naming the five roles, which keeps the delegation tree two levels deep.

No preset mounts a PTC root, the plugin manager, or any row that can change the composition or an authorization.

## The tool subset

[`clh-cinlan-security-preset`](../../packages/cinlan/cinlan-security-preset/README.md) installs two layers in the preset's scope. The deny list feeds `ctx.tools.restrict({ deny })`, which removes a name from the catalog and the system prompt of every Agent composed from the preset, whether the Host plane or a row of the preset offers it. The allowlist feeds `ctx.tools.guard()`, which refuses at execution every call outside it — including a tool an Agent's own context registered, which no restriction masks. A name both lists hold stays denied.

The default allowlist holds the sixteen security tools, `read`, `glob`, `grep`, `web_search`, `web_fetch`, `skill`, `subagent`, `list_agents`, `send_message`, and `todo_write`; a role preset passes the same list without `subagent`. `present` is denied unless `allowPresent` is set, and `run_code` is refused by the guard because `restrict()` cannot name the reserved PTC entry.

## The concurrency gate

The subagent registry is a Host service, so a preset cannot carry its own limit. The bundle patch overrides the base `subagent` row with `maxActiveSubagents: 3`: a profile that stacks `@cinlan/cinlan-security-bundle` runs every subagent tree with at most three active children.

## Further exploration

- [Security research authorization scope](security-scope.md) — the grant store and the per-session gate every preset mounts.
- [Security research execution backends](security-backend.md) — `security_exec`, the only execution entry of a role.
- [Subagent subsystem](subagent.md) — the provider registry, activations, and depth budget the commander delegates through.
