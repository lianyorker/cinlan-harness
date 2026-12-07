/** The ssh command lines this package starts: connection options, the remote command, and the probe classification. */

import type { SshMcpServer, SshProbeResult, SshProbeVerdict } from './types.ts'

/**
 * Options this package sets itself. A user-supplied copy is refused: the first value wins, and the package's own
 * is the enforced one.
 */
export const RESERVED_SSH_OPTIONS: ReadonlySet<string> = new Set([
  'batchmode', 'stricthostkeychecking', 'userknownhostsfile', 'hostkeyalias', 'connecttimeout', 'serveraliveinterval',
])

/** An ssh option as a settings row holds it: `Keyword=value`. */
const SSH_OPTION = /^([A-Za-z][A-Za-z0-9]*)=(.*)$/

/** A SHA256 host-key fingerprint as OpenSSH prints it. */
const FINGERPRINT = /^SHA256:[A-Za-z0-9+/]{43}$/

/**
 * Quote one word for the remote login shell, which re-parses the command line ssh concatenates.
 * @param word - one argument of the remote command.
 * @returns the word in POSIX single quotes, with every embedded quote escaped.
 */
export function quoteRemote(word: string): string {
  return "'" + word.replace(/'/g, "'\\''") + "'"
}

/**
 * Build the command ssh runs on the host: `env` with the server's variables, then the command and its arguments.
 * @param server - the SSH-transport server entry.
 * @returns the remote command line, each word quoted for the remote shell.
 */
export function remoteCommand(server: SshMcpServer): string[] {
  return [
    ...['env', ...Object.entries(server.env).map(([key, value]) => key + '=' + value), server.command, ...server.args].map(quoteRemote),
  ]
}

/**
 * Validate one user-supplied ssh option line.
 * @param line - one settings row.
 * @returns the error naming the row, or undefined when the option is accepted.
 */
export function sshOptionError(line: string): string | undefined {
  const match = SSH_OPTION.exec(line)
  if (match === null) return 'an ssh option is Keyword=value'
  const keyword = match[1] ?? ''
  if (RESERVED_SSH_OPTIONS.has(keyword.toLowerCase())) return '"' + keyword + '" is set by this package'
  return undefined
}

/**
 * Whether a string is a SHA256 host-key fingerprint.
 * @param value - candidate fingerprint.
 * @returns true for `SHA256:` followed by 43 base64 characters.
 */
export function isFingerprint(value: string): boolean {
  return FINGERPRINT.test(value)
}

/** The verbose line ssh prints after a key exchange, naming the offered key. */
const HOST_KEY_LINE = /Server host key: \S+ (SHA256:\S+)/

/**
 * Classify one probe run from its exit code and stderr.
 * @param exitCode - ssh's exit code, or null when a signal ended it.
 * @param stderr - ssh's stderr, with `-v` diagnostics.
 * @param pin - the fingerprint pinned for the host, when one is.
 * @returns the verdict, the offered fingerprint, and ssh's output when the host was unreachable.
 */
export function classifyProbe(exitCode: number | null, stderr: string, pin: string | undefined): SshProbeResult {
  const fingerprint = HOST_KEY_LINE.exec(stderr)?.[1]
  const base = { durationMs: 0 }
  if (exitCode === 0) return { verdict: 'reachable', ...base, ...fingerprint === undefined ? {} : { fingerprint } }
  const changed = /REMOTE HOST IDENTIFICATION HAS CHANGED/i.test(stderr)
  if (changed || (fingerprint !== undefined && pin !== undefined && fingerprint !== pin && /Host key verification failed/i.test(stderr))) {
    return { verdict: 'changed-key', ...base, ...fingerprint === undefined ? {} : { fingerprint }, output: trim(stderr) }
  }
  if (/Host key verification failed/i.test(stderr)) {
    return { verdict: 'unknown-key', ...base, ...fingerprint === undefined ? {} : { fingerprint }, output: trim(stderr) }
  }
  return { verdict: 'unreachable', ...base, ...fingerprint === undefined ? {} : { fingerprint }, output: trim(stderr) }
}

/** Keep ssh's output short enough for a settings row, without the `-v` diagnostics that preceded the failure. */
function trim(text: string): string {
  const trimmed = text.split('\n').filter(line => !/^debug\d+:/.test(line)).join('\n').trim()
  return trimmed.length > 2000 ? trimmed.slice(-2000) : trimmed
}

export type { SshProbeVerdict }
