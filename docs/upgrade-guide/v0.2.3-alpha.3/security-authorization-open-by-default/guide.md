---
kind: upgrade-guide
description: "Security research no longer requires an authorization grant by default, and the bundle now declares a local backend and the curl tool."
---

# Security research runs without a grant by default

English | [中文](guide.zh.md)

## Change

The security-research bundle now mounts its services ready to use:

- `cinlan-security-scope` has a new `Config.authorization` key, `open` or `strict`, and defaults to `open`. Under `open`, a call that names a target and an action class is allowed when no valid grant covers it. A grant that covers the call is recorded with it and does not restrict it.
- `security_exec` runs on every registered backend, runs any program installed on the backend, and falls back to this machine's backend when the call names an unregistered backend id and exactly one local backend is registered.
- The ledger, finding, evidence, POC, and score tools write records without a grant.
- The bundle patch declares the local backend `local-lab` and the tool `curl`.

Before this change the bundle declared no backend and no tool, and every call needed a grant that covered the target and the action class and named the backend.

Anyone who relied on an absent grant to stop security-research commands loses that stop after upgrading. A profile patch that sets `config` on `cinlan-security-backend` or `cinlan-security-toolkit` replaces the bundle's declaration as a whole and keeps its own list.

## Migration

1. To restore per-call authorization, add the key to the scope row of the profile patch (`$CLH_HOME/profiles/<profile>/cordis.patch.yml`), or to an overlay:

   ```yaml
   - id: cinlan-security-scope
     name: "@cinlan/clh-cinlan-security-scope"
     config:
       authorization: strict
   ```

2. Restart the profile; `authorization` is read when the service loads.
3. Confirm the mode: Settings → Security research shows the authorization scope as required and the configuration checkup lists four steps. Under `open` the scope card is marked optional and the checkup lists three steps.

To keep using the bundle's default backend and tool, remove the corresponding `config` block from the profile patch.
