---
kind: upgrade-guide
description: "Creator mode replaces its four skills with one `clh-doc` skill, and the repository documentation skill becomes `clh-doc-writing`."
---

# `clh-doc` replaces the Creator mode skills

English | [中文](guide.zh.md)

## Change

Creator mode offered four skills from `@cinlan/clh-agent-preset`: `cordis-plugin-development`, `editing-cordis-compositions`, `cordis-composition-reference`, and `agent-experience`. It now offers one skill, `clh-doc`. Its former content is in files that `clh-doc` reads on demand, under `skills/clh-doc/references/` and `skills/clh-doc/templates/` of that package. The old skill names no longer appear in the skill catalog, and loading one by name fails.

In a CLH source checkout, the documentation-writing skill `.agents/skills/clh-doc` is now `.agents/skills/clh-doc-writing`, named `clh-doc-writing`.

This affects Creator mode users whose prompts, saved instructions, or own skills name an old skill, and compositions or scripts that read files at the old paths.

## Migration

1. Replace each old skill name in prompts, instructions, and skills with `clh-doc`; for the source checkout documentation skill, use `clh-doc-writing`.
2. Replace file paths under `@cinlan/clh-agent-preset/skills/` as follows:

   | Old path | New path |
   |---|---|
   | `cordis-plugin-development/SKILL.md` | `clh-doc/references/plugin-development.md` |
   | `cordis-plugin-development/references/<file>` | `clh-doc/references/<file>` |
   | `cordis-plugin-development/templates/<name>/` | `clh-doc/templates/<name>/` |
   | `editing-cordis-compositions/SKILL.md` | `clh-doc/references/compositions.md` |
   | `cordis-composition-reference/SKILL.md` | `clh-doc/references/composition-reference.md` |
   | `cordis-composition-reference/references/packages.md` | `clh-doc/references/packages.md` |
   | `agent-experience/SKILL.md` | `clh-doc/references/tool-design.md` |

3. A composition that sets `customSkillDirs` to the package's `skills` directory needs no change.
4. Rename or remove a skill named `clh-doc` in a project's `.clh/skills/` or `.agents/skills/`: project skills take precedence and would hide the packaged one. In a CLH source checkout, update the checkout to a revision that contains this change, which renames the repository skill.
5. Start a new Creator mode session with an installation or revision that contains this change, and confirm that the skill catalog lists `clh-doc` and none of the four skills this package shipped before.
