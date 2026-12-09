/**
 * The probe vocabulary of the security toolchain: how a declared probe command
 * becomes the command lines one backend runs, and how a version answer is read.
 *
 * A declaration may name the platform's executable locator with the literal
 * word `{locator}`. A backend on this machine runs the locator of this
 * machine's platform; a backend on another host, whose platform no declaration
 * states, runs both forms and the answers are folded together.
 * @module @cinlan/clh-cinlan-security-toolkit/src/probe
 */

import type { BackendKind } from '@cinlan/clh-cinlan-security-backend'
import type { ToolDeclaration } from './types.ts'

/** The word a declared command uses to name the platform's executable locator. */
export const LOCATOR_TOKEN = '{locator}'

/** The word a declared proxy argument uses to name a tunnel's SOCKS endpoint. */
export const SOCKS_TOKEN = '{socks}'

/** The locator Windows provides. */
export const WINDOWS_LOCATOR = 'where.exe'

/** The locator POSIX systems provide. */
export const POSIX_LOCATOR = 'which'

/**
 * The command lines one declaration becomes on one backend.
 * @param argv - the declared command, which may hold {@link LOCATOR_TOKEN}.
 * @param kind - where the backend runs a command.
 * @returns one command line for a backend on this machine, both platform forms for a backend on another host,
 * and the declared command itself when it names no locator.
 */
export function probeCandidates(argv: readonly string[], kind: BackendKind): string[][] {
  if (!argv.includes(LOCATOR_TOKEN)) return [[...argv]]
  const windows = argv.map(word => word === LOCATOR_TOKEN ? WINDOWS_LOCATOR : word)
  const posix = argv.map(word => word === LOCATOR_TOKEN ? POSIX_LOCATOR : word)
  if (kind !== 'local') return [windows, posix]
  return [process.platform === 'win32' ? windows : posix]
}

/**
 * The version one version command printed.
 * @param text - the command's standard output.
 * @returns the first non-empty line, or undefined when the output holds none.
 */
export function readVersion(text: string): string | undefined {
  const line = text.split('\n').map(part => part.trim()).find(part => part.length > 0)
  return line === undefined ? undefined : line.slice(0, 200)
}

/**
 * Why one declaration is unusable, or undefined when it is usable.
 * @param tool - the declaration to check.
 * @returns the reason, or undefined.
 */
export function declarationError(tool: ToolDeclaration): string | undefined {
  if (tool.name.length === 0) return 'a declared tool needs a non-empty name'
  if (tool.probeArgv.length === 0) return `tool "${tool.name}" needs a probe command`
  if (tool.probeArgv.some(word => word.length === 0)) return `tool "${tool.name}" has an empty word in its probe command`
  if (tool.versionArgv !== undefined && (tool.versionArgv.length === 0 || tool.versionArgv.some(word => word.length === 0))) {
    return `tool "${tool.name}" has an empty version command`
  }
  if (tool.proxyArgs !== undefined) {
    if (tool.proxyArgs.length === 0 || tool.proxyArgs.some(word => word.length === 0)) {
      return `tool "${tool.name}" has an empty proxy argument`
    }
    // A declaration that cannot carry the endpoint would let a tunnel call run with no proxy at all.
    if (!tool.proxyArgs.some(word => word.includes(SOCKS_TOKEN))) {
      return `tool "${tool.name}" declares proxy arguments without the ${SOCKS_TOKEN} placeholder`
    }
  }
  return undefined
}
