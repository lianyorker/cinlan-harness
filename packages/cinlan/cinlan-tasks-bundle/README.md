---
description: "Profile bundle that mounts the cinlan-tasks task-source service and its browser panel into a Cordis profile."
kind: "package-reference"
---
# @cinlan/cinlan-tasks-bundle
## Summary
Use this package to add the Tasks panel to a Cordis profile. The bundle patch inserts one plugin row that mounts `@cinlan/clh-cinlan-tasks`, the Host owner of the `cinlanTasks` Remote namespace, and one row that mounts `@cinlan/clh-client-ui-tasks`, the browser half that registers the sidebar entry and the main panel. A profile that lists this bundle after `@cinlan/clh-base` gains issue browsing on GitHub, GitLab, and Gitee for the workspaces it registers.
## Dev Note
- The bundle itself carries no code: `cordis.patch.yml` inserts the two plugin rows, and the implementation packages come from the same installation as the running clh.
## Model Experience

None, as this bundle only inserts plugin rows and touches no prompt, message, schema, stream, or tool result.

#### KV Cache effect

None; the bundle never assembles or sends provider requests.
## Known Limitations and Deferred Work
- No shipped profile template lists the bundle; a profile gains the panel only when its own bundle list names it, and the installation carries it through `apps/cli`.
- The Host service needs the storage hub, a backend, and the domain form (the rows the workspace registry already requires) for its issue-to-session links.
