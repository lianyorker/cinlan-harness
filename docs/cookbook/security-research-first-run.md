# Run a first security-research drill on a new machine

English | [中文](security-research-first-run.zh.md)

This page takes a machine that has just installed clh to one authorized `security_exec` call and one exported report. It assumes the security-research bundle has never been mounted on this machine; every step names the command or path to use and how to tell that it worked.

## Before you start

- clh is installed and the profile you will use has been booted once, so `$CLH_HOME/profiles/<profile>/` exists ([contributor setup](../development.md), [CLI help](../cli-help.md)).
- The `@cinlan/cinlan-security-bundle` package is available to that profile, because the installation ships it or because it is installed into the profile.
- You know which host runs the commands and which tools are installed there. The templates declare only `node`, `git`, and `curl`; any other tool you declare must really be installed, or the environment check reports it as blocked.

## 1. Mount the bundle

Add the bundle to the profile's ordered bundle list in `$CLH_HOME/profiles/<profile>/package.json`:

```json
{
  "clh": {
    "profile": {
      "bundles": [
        "@cinlan/clh-base",
        "@cinlan/clh-web-app",
        "@cinlan/cinlan-security-bundle"
      ]
    }
  }
}
```

Keep the bundles the profile already selects and append this one at the end, because a later layer overrides an earlier one. `clh plugin --profile <profile> add @cinlan/cinlan-security-bundle` installs the package into the profile through pnpm and selects it, which reaches the same list when the package comes from a registry.

Verify: `clh --profile <profile> --dump-config` prints the composed tree and exits without starting the application, and the dump lists the fourteen rows this bundle inserts, from `cinlan-security-range` to `client-ui-security-admin`. A bundle the profile cannot resolve is reported as skipped at launch and the remaining layers still load.

## 2. Enable an environment template

The bundle's own patch inserts plugin rows with empty configuration, so a freshly mounted profile declares no execution host, no tool, and no egress probe endpoint. The [bundle package](../../packages/cinlan/cinlan-security-bundle/README.md) ships four copy-ready fragments under `presets/environments/`; for a first drill on this machine, use `lab-local.patch.yml`.

The profile patch file is a top-level YAML array whose initial content is `[]`. Replace `[]` with the fragment's `- id:` entries, or append them at the same level when the file already holds entries. One launch can also carry the fragment without copying it:

```bash
clh --profile web --patch /path/to/presets/environments/lab-local.patch.yml
```

Execution hosts, tools, and egress are ordinary Config rather than volatile, so restart the profile after the edit; only a grant can be written while the profile runs.

Verify: the dump shows `cinlan-security-backend` with one `local` backend `local-lab` and `cinlan-security-toolkit` with the `node`, `git`, and `curl` declarations. After the restart, Settings → Security research → Execution hosts and egress lists 本机（local-lab）.

## 3. Write the grant

`security_exec` refuses every call whose action, target, and current time no grant covers, and it refuses a grant that names no backend. `presets/environments/grants/lab-local.json` is such a record for the template above; copy it into the store and replace `targets` and `window` with your own:

```bash
cp presets/environments/grants/lab-local.json "$CLH_HOME/security/grants/lab-local.json"
```

The file name without `.json` must equal the record's `id`. Settings → Security research → Authorization scope writes the same record through the owning service and is the only place a grant is edited in the browser; the [settings page reference](../../packages/cinlan/client-ui-security-admin/README.md) owns the cards. The store reads the directory on every evaluation, so a record copied by hand authorizes the next call without a restart.

Verify: the Authorization scope card lists `lab-local`. A record the store rejects is listed with the reason it carries no grant, so a wrong `targets` entry or a window that does not start before it ends shows up there instead of disappearing. The [authorization scope README](../../packages/cinlan/cinlan-security-scope/README.md) owns the field rules.

## 4. Probe the environment

Settings → Security research → Environment check runs one preflight per declared backend, and Execution hosts and egress re-runs the egress probes. One preflight reads connectivity, the host key, the jump chain, the trust of every hop, egress, the proxy pool, the toolchain, resources, and the helper; the [toolchain README](../../packages/cinlan/cinlan-security-toolkit/README.md) owns each item.

Verify: for `local-lab` every item reports `ok`, and toolchain reports `ok` when `node`, `git`, and `curl` are installed. A declared tool that is not installed makes toolchain `blocked`; install it there or remove its declaration. An item that could not be read reports `unknown`, never `ok`.

## 5. Run the first drill

Start a new Session under the `security-research` preset. That preset mounts the authorization guard and `security_exec` in its own Session, so an ordinary Session gains neither.

Verify: the Session panel's security-research section shows the preset the Session runs, and the Environment row of a security-research Session shows how many execution hosts, grants, and declared tools the last probe found. Ask the commander to run one command against a target your grant covers: it calls `security_exec` with an action class, a bare host as target, and the argv of a declared tool. A refusal names the missing grant field, the undeclared program, or the backend that lacks the tool.

## 6. Export the report

`security_report_export` writes the Markdown report of one engagement to `$CLH_HOME/security/reports/<engagementId>/report.md`, and the Security research panel reads the same file.

Verify: the file exists under that path and the panel lists the report of that engagement.

## Where the data lives

Every security-research record lives under `$CLH_HOME/security`. The table names the owner of each path and the source line that builds it.

| Path | Owner | Source |
|---|---|---|
| `~/.clh/security/ledger.db` | ledger store | `packages/cinlan/cinlan-security-store/src/index.ts:1034` |
| `~/.clh/security/grants/<id>.json` | authorization scope | `packages/cinlan/cinlan-security-scope/src/index.ts:205` |
| `~/.clh/security/engagements/` | ledger store, imported once from disk | `packages/cinlan/cinlan-security-store/src/index.ts:1044` |
| `~/.clh/security/reports/<id>/report.md` | ledger export, read by the panel | `packages/cinlan/cinlan-security-ledger/src/index.ts:183`, `packages/cinlan/cinlan-security-range/src/index.ts:250` |

## Further reading

- [Security research bundle](../../packages/cinlan/cinlan-security-bundle/README.md) — the rows this bundle inserts and the templates it ships.
- [Environment templates and tool catalog](../../packages/cinlan/cinlan-security-bundle/presets/environments/tool-catalog.md) — the probe and version commands to declare after you install a tool.
- [Execution backends](../../packages/cinlan/cinlan-security-backend/README.md) — backend declarations, ssh chains, and proxy pools.
- [Egress policy](../../packages/cinlan/cinlan-security-egress/README.md) — the probe endpoints and the DNS probe a backend on another host needs.
- [Authorization scope](../../packages/cinlan/cinlan-security-scope/README.md) — the grant fields and the denial codes.
- [Ledger](../../packages/cinlan/cinlan-security-ledger/README.md) — engagements, assets, findings, and the report export.
