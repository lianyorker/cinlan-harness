/**
 * The egress probe itself: the command line one machine runs to learn the
 * address its traffic leaves from, how the answer is read, and how an address
 * is reduced to the hash the service keeps.
 *
 * An address is never retained or logged in plain text: the service compares
 * addresses while it holds them and stores only {@link hashAddress} of each.
 * @module @cinlan/clh-cinlan-security-egress/src/probe
 */

import { createHash } from 'node:crypto'
import { isIP } from 'node:net'
import type { DnsProbeCommand, ProbeCommand } from './types.ts'

/**
 * The default probe command: Node fetches the endpoint the service appends and
 * prints the response body. A deployment whose machine has no Node overrides
 * `probeCommand` with its own client, for example `curl -sS --fail`.
 */
export const DEFAULT_PROBE_SCRIPT = 'fetch(process.argv[1]).then(r => { if (!r.ok) process.exit(1); return r.text() })'
  + '.then(t => process.stdout.write(t.trim())).catch(() => process.exit(1))'

/** The default probe command this package runs when a deployment names none. */
export const DEFAULT_PROBE_COMMAND: ProbeCommand = { program: 'node', args: ['-e', DEFAULT_PROBE_SCRIPT] }

/**
 * The command line that reads one machine's egress address.
 * @param command - the deployment's probe program and its leading arguments.
 * @param url - the endpoint to ask; it is the last argument.
 * @returns program, arguments, and the endpoint, with no shell interpretation.
 */
export function probeArgv(command: ProbeCommand, url: string): string[] {
  return [command.program, ...command.args, url]
}

/** The word a declared DNS probe uses to name the domain it resolves. */
export const DNS_NAME_TOKEN = '{name}'

/**
 * The command line that resolves one name.
 * @param command - the deployment's DNS probe and the name it resolves.
 * @returns program and arguments with the name substituted, with no shell interpretation.
 */
export function dnsProbeArgv(command: DnsProbeCommand): string[] {
  return command.argv.map(word => word.replaceAll(DNS_NAME_TOKEN, command.name))
}

/**
 * The answers one DNS probe printed.
 * @param text - the probe's standard output.
 * @returns every non-empty line, trimmed; empty when the probe printed none.
 */
export function readAnswers(text: string): string[] {
  return text.split('\n').map(line => line.trim()).filter(line => line.length > 0)
}

/**
 * Read one address from a probe's output.
 * @param text - the probe's standard output.
 * @returns the address, or undefined when the output is not exactly one IP address.
 */
export function readAddress(text: string): string | undefined {
  const trimmed = text.trim()
  return isIP(trimmed) === 0 ? undefined : trimmed
}

/**
 * Reduce one address to the short hash the service stores and logs.
 * @param address - the address the probe returned.
 * @returns the first 12 hexadecimal characters of its SHA-256 digest.
 */
export function hashAddress(address: string): string {
  return createHash('sha256').update(address).digest('hex').slice(0, 12)
}
