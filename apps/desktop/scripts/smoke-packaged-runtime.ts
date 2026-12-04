/** Validate the assembled application, including native Office conversion outside ASAR. */
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { desktopArtifactOutput, resolveDesktopBuildTarget, resolveDesktopTargetBuildPaths } from './desktop-build-paths.mjs'
import { readDesktopRuntime, verifyDesktopRuntime } from '../src/runtime-tree.ts'
import { verifyWindowsCode } from './windows-runtime-signature.mjs'
import { smokePreparedRuntime } from './smoke-prepared-runtime.ts'
import { resolveDesktopPackageTarget } from './package-target.ts'

const paths = resolveDesktopTargetBuildPaths()
// The packaged-runtime smoke runs the installed Electron as Node, which is Low integrity on Windows and
// cannot write the Medium-labeled system temp; default the scratch root to the build tree like prepare-clh does.
if (process.env.CLH_DESKTOP_SMOKE_TMP === undefined) {
  process.env.CLH_DESKTOP_SMOKE_TMP = join(paths.root, 'tmp')
  mkdirSync(process.env.CLH_DESKTOP_SMOKE_TMP, { recursive: true })
}
const { values } = parseArgs({ options: { unsigned: { type: 'boolean', default: false }, 'skip-notarization': { type: 'boolean', default: false } }, allowPositionals: false })
const target = resolveDesktopBuildTarget()
const windows = target === 'win-x64'
const artifacts = desktopArtifactOutput(paths, { unsigned: values.unsigned, skipNotarization: values['skip-notarization'] }).directory
const application = windows ? join(artifacts, 'win-unpacked')
  : join(artifacts, target === 'mac-arm64' ? 'mac-arm64' : 'mac', 'Cinlan Harness.app', 'Contents')
const resources = join(application, windows ? 'resources' : 'Resources')
const executable = windows ? join(application, 'Cinlan Harness.exe') : join(application, 'MacOS', 'Cinlan Harness')
const descriptor = await verifyDesktopRuntime(paths.clh, readDesktopRuntime(paths.clh).release.version,
  resolveDesktopPackageTarget(target))
if (windows && !values.unsigned) await verifyWindowsCode(application)
await smokePreparedRuntime(join(resources, 'app.asar', 'clh'), executable, join(resources, 'runtime'), descriptor)
// This smoke is the last stage of windows-package. The Host's LibreOffice and terminal workers can
// keep the tsx event loop alive after every check resolved — the run then completes with no error and
// never exits (observed on Windows), so exit explicitly instead of relying on natural drain.
if (process.platform === 'win32') process.exit(0)
