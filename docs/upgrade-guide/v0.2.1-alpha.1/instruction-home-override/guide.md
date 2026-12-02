---
kind: upgrade-guide
description: "The `agent-instructions` row no longer accepts `clhHome`; instruction loading always resolves the harness home from `$CLH_HOME` or `~/.clh`."
---

# Instruction loading resolves one harness home

English | [中文](guide.zh.md)

## Change

`@cinlan/clh-agent-instructions` removed its `clhHome` config field. The plugin resolves the harness home through `resolveClhHome()` from `@cinlan/clh-home-paths`, like every other harness consumer: the home is `$CLH_HOME` when it is set and non-blank, otherwise `~/.clh`, with tilde expansion.

A `cordis.yml`, profile patch, or `--patch` overlay that still sets `clhHome` on the `agent-instructions` row has no effect: the row keeps the stray key and the plugin ignores it, so instruction loading follows the process home. Other providers, such as `clh-skill-filesystem` and `clh-shell-env`, keep their own home fields; this removal covers the instruction loader only.

## Migration

1. Delete `clhHome` from the `agent-instructions` row in `cordis.yml`, `$CLH_HOME/cordis.patch.yml`, `$CLH_HOME/profiles/<profile>/cordis.patch.yml`, and any `--patch` overlay.
2. Where the override pointed at a non-default home, export `CLH_HOME` for the process instead, so every harness consumer reads that home.
3. Confirm with `clh --profile <profile> --dump-config` that the `agent-instructions` row lists only its remaining fields, and that a new session's first request shows `Instructions from: $CLH_HOME/AGENTS.md` (or `~/.clh/AGENTS.md`) when that file exists.
