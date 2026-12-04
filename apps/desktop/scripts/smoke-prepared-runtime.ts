/** Check payloads and Host boot with private native-cache and Harness directories. */
import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { runtimeArchivePath } from '../../desktop-host/src/cli.ts'
import { desktopNodeEnvironment } from '../src/node-environment.ts'
import type { DesktopRuntimeDescriptor } from '../src/runtime-tree.ts'
import { scrubWindowsSigningEnvironment } from './windows-sign.mjs'
import { smokeDesktopRuntime } from './smoke-runtime.ts'
import { verifyRuntimeArchive } from './verify-runtime-archive.ts'

/**
 * Exercise real runtime files and Host composition, including an ASAR root when packaged.
 * @param root Prepared or archived clh directory.
 * @param node Target Electron executable.
 * @param resourcesRuntime External runtime directory beside the archive.
 * @param descriptor Runtime descriptor already verified against the selected target, which may differ from the build host.
 * @returns Resolves after archive integrity, payload checks, Host startup, Office conversion and teardown.
 */
/** Directory for packaging-time scratch space, shared with the Electron Node-mode smoke fixtures.
 * Windows runs the bundled Electron binary's Node mode at Low integrity, which cannot write the
 * Medium-labeled system temp; the build tree under .desktop-build carries a Low no-write-up label. */
export function smokeScratchRoot(): string {
  return process.env.CLH_DESKTOP_SMOKE_TMP ?? tmpdir()
}

/** Temp-directory env overlay mirroring the scratch root into every smoke child. */
function smokeTempOverlay(root: string): Pick<NodeJS.ProcessEnv, 'TMP' | 'TEMP' | 'TMPDIR'> {
  return { TMP: root, TEMP: root, TMPDIR: root }
}

export async function smokePreparedRuntime(
  root: string, node: string, resourcesRuntime: string, descriptor: DesktopRuntimeDescriptor,
): Promise<void> {
  // Propagate the scratch root to the Electron child process: its own os.tmpdir() otherwise
  // resolves the Medium-integrity system temp, which the Low-integrity child cannot write.
  const environment = { ...scrubWindowsSigningEnvironment(process.env), NODE_OPTIONS: '',
    CLH_DESKTOP_SMOKE_TMP: smokeScratchRoot(),
    NARB_NATIVE_CACHE_DIR: '', NARB_DISABLE_NATIVE_CACHE: '0' }
  const cache = await mkdtemp(join(smokeScratchRoot(), 'desktop-native-smoke-'))
  environment.NARB_NATIVE_CACHE_DIR = cache
  // The bundled Electron's Node mode runs at Low integrity on Windows and cannot write the
  // Medium-labeled system temp; point TMP/TEMP/TMPDIR at the scratch root for every child
  // (office-kit's mkdtemp, LibreOffice, pnpm) so nothing resolves a Medium-only path.
  Object.assign(environment, smokeTempOverlay(smokeScratchRoot()))
  try {
    const archive = runtimeArchivePath(root)
    if (archive !== undefined) await verifyRuntimeArchive(archive, descriptor)
    const { stdout } = await promisify(execFile)(node, [
      '--expose-internals', resolve(import.meta.dirname, '../tests/fixtures/runtime-payload-smoke.mjs'), root, resourcesRuntime,
    ], { timeout: 120_000, windowsHide: true,
      env: desktopNodeEnvironment(node, join(resourcesRuntime, 'bin'), environment) }).catch((error: unknown) => {
      if (error instanceof Error) {
        if ('stdout' in error && typeof error.stdout === 'string') process.stdout.write(error.stdout)
        if ('stderr' in error && typeof error.stderr === 'string') process.stderr.write(error.stderr)
        if ('killed' in error && 'signal' in error) {
          process.stderr.write(`runtime payload: killed=${String(error.killed)}, signal=${String(error.signal)}\n`)
        }
      }
      throw error
    })
    process.stdout.write(stdout)
    await smokeDesktopRuntime(root, node, descriptor, environment, resourcesRuntime)
  } finally {
    await rm(cache, { recursive: true, force: true })
  }
}
