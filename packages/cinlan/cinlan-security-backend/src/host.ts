/**
 * Host-name validation shared by the tool arguments and the reverse forward:
 * both accept a bare host and nothing that could carry a scheme, a port, or a
 * path into a command line.
 * @module @cinlan/clh-cinlan-security-backend/src/host
 */

import { isIP } from 'node:net'

/**
 * Whether the text is a bare host: an IP address or a domain name, never a URL,
 * a host:port pair, or a CIDR block.
 * @param value - the text to check.
 * @returns true for an IP address or a domain name whose labels are well formed.
 */
export function isBareHost(value: string): boolean {
  if (isIP(value) !== 0) return true
  if (value.includes('/') || value.includes(':')) return false
  const name = value.endsWith('.') ? value.slice(0, -1) : value
  if (name.length === 0 || name.length > 253) return false
  return name.split('.').every(label =>
    label.length > 0 && label.length <= 63 && /^[A-Za-z0-9-]+$/.test(label)
    && !label.startsWith('-') && !label.endsWith('-'))
}
