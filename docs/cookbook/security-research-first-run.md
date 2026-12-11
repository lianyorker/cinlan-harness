# Run a first security-research drill on a new machine

English | [中文](security-research-first-run.zh.md)

This page takes a machine that has just installed clh to one `security_exec` call and one exported report. It assumes the security-research bundle has never been mounted on this machine. The bundle works without a grant: under the factory configuration the authorization guard runs in `open` mode, so a new Session can run a command on this machine as soon as the bundle is mounted.

## Before you start

- clh is installed and the profile you will use has been booted once, so `$CLH_HOME/profiles/<profile>/` exists ([contributor setup](../development.md), [CLI help](../cli-help.md)).
- The `@cinlan/cinlan-security-bundle` package is available to that profile, because the installation ships it or because it is installed into the profile.
- `curl` is installed on the machine that runs the commands. Every supported platform ships it.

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

The bundle's own patch declares the two rows a first run needs: `cinlan-security-backend` with one `local` backend named `local-lab`, and `cinlan-security-toolkit` with the `curl` tool. No other configuration is required.

Verify: `clh --profile <profile> --dump-config` prints the composed tree and exits without starting the application. The dump lists the fourteen rows this bundle inserts, from `cinlan-security-range` to `client-ui-security-admin`, `cinlan-security-backend` with the backend `local-lab`, and `cinlan-security-toolkit` with the tool `curl`. A bundle the profile cannot resolve is reported as skipped at launch and the remaining layers still load.

## 2. Select the commander and paste the target

Start a new Session under the `security-research` preset. That preset mounts the authorization guard and `security_exec` in its own Session, so an ordinary Session gains neither. Paste the target into the first message and start the run. The commander delegates the work to the five role presets, which call `security_exec` with an action class, a bare host as target, and the argv of a program.

Verify: the Session panel's security-research section shows the preset the Session runs, and the Environment row of a security-research Session shows the declared execution hosts, `Authorization open`, and how many declared tools the last probe found. Settings → Security research → Authorization scope is titled `Authorization scope (optional)` and states that the current mode is open.

## 3. Check the environment

Settings → Security research → Configuration check offers three steps: declare execution hosts, declare tools, and start probing. Under `open` authorization a grant is not one of them, and the records the grant store holds are listed as they stand.

Verify: for `local-lab` every item reports `ok`, and toolchain reports `ok` when `curl` is installed. A tool you declared that is not installed makes toolchain `blocked`; install it or remove its declaration. An item that could not be read reports `unknown`, never `ok`.

## 4. Export the report

`security_report_export` writes the Markdown report of one engagement to `$CLH_HOME/security/reports/<engagementId>/report.md`, and the Security research panel reads the same file.

Verify: the file exists under that path and the panel lists the report of that engagement.

## Optional: restore per-record authorization

The default does not require a grant. To deny every call that no valid grant record covers, set `authorization` to `strict` on the `cinlan-security-scope` row of the profile's `cordis.patch.yml` and restart the profile:

```yaml
- id: cinlan-security-scope
  config:
    authorization: strict
```

Under `strict`, `security_exec` refuses a call whose action, target, and current time no grant covers, and it refuses a grant that names no backend. Write the grant in Settings → Security research → Authorization scope, which is the only place a grant is written; the page then lists four steps again. The [authorization scope README](../../packages/cinlan/cinlan-security-scope/README.md) owns the field rules and the denial codes.

## Optional: more tools, a remote execution host, and egress

A tool declaration feeds the configuration check and does not limit what runs: under `open` authorization an installed tool that is not declared runs as well. To list an installed tool in the check, add its row to `cinlan-security-toolkit` `config.tools`; the rows of common tools are in the [tool catalog](../../packages/cinlan/cinlan-security-bundle/presets/environments/tool-catalog.md).

The [bundle package](../../packages/cinlan/cinlan-security-bundle/README.md) ships copy-ready fragments under `presets/environments/` for a machine that needs more than the factory configuration: three tools on this machine (`lab-local.patch.yml`), one host reached over ssh (`vps.patch.yml`), a jump chain, and a proxy pool. A profile gains one when its own `cordis.patch.yml` or a `--patch` overlay carries it, and a restart applies it. A backend on another host also needs the egress probe endpoints of the [egress policy](../../packages/cinlan/cinlan-security-egress/README.md).

## Where the data lives

Every security-research record lives under `$CLH_HOME/security`. The table names the owner of each path and the source that builds it.

| Path | Owner | Source |
|---|---|---|
| `~/.clh/security/ledger.db` | ledger store | `packages/cinlan/cinlan-security-store/src/index.ts` |
| `~/.clh/security/grants/<id>.json` | authorization scope | `packages/cinlan/cinlan-security-scope/src/index.ts` |
| `~/.clh/security/engagements/` | ledger store, imported once from disk | `packages/cinlan/cinlan-security-store/src/index.ts` |
| `~/.clh/security/reports/<id>/report.md` | ledger export, read by the panel | `packages/cinlan/cinlan-security-ledger/src/index.ts`, `packages/cinlan/cinlan-security-range/src/index.ts` |

## Further reading

- [Security research bundle](../../packages/cinlan/cinlan-security-bundle/README.md) — the rows this bundle inserts, the configuration it declares, and the templates it ships.
- [Environment templates and tool catalog](../../packages/cinlan/cinlan-security-bundle/presets/environments/tool-catalog.md) — the probe and version commands to declare after you install a tool.
- [Execution backends](../../packages/cinlan/cinlan-security-backend/README.md) — backend declarations, ssh chains, and proxy pools.
- [Egress policy](../../packages/cinlan/cinlan-security-egress/README.md) — the probe endpoints and the DNS probe a backend on another host needs.
- [Authorization scope](../../packages/cinlan/cinlan-security-scope/README.md) — the authorization modes, the grant fields, and the denial codes.
- [Ledger](../../packages/cinlan/cinlan-security-ledger/README.md) — engagements, assets, findings, and the report export.
