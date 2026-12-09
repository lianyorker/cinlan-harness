/**
 * The cordis.yml fragments the configuration checkup offers to copy: the
 * backend row and the tools row of the lab-local environment template. The
 * fragments are the template's own text; the sentence that says where to paste
 * them is dictionary copy.
 */

/** The environment template the fragments come from. */
export const PRESET_PATCH_FILE = 'packages/cinlan/cinlan-security-bundle/presets/environments/lab-local.patch.yml'

/** The template's backend row: one local execution backend. */
export const BACKEND_SNIPPET = `- id: cinlan-security-backend
  config:
    backends:
      - id: local-lab
        kind: local
        label: "本机（local-lab）"
`

/** The template's tools row: three tools every host is expected to carry. */
export const TOOLS_SNIPPET = `- id: cinlan-security-toolkit
  config:
    tools:
      - name: node
        probeArgv: ['{locator}', 'node']
        versionArgv: ['node', '--version']
        requiredFor: [recon]
      - name: git
        probeArgv: ['{locator}', 'git']
        versionArgv: ['git', '--version']
        requiredFor: [recon]
      - name: curl
        probeArgv: ['{locator}', 'curl']
        versionArgv: ['curl', '--version']
        requiredFor: [recon, scan]
`
