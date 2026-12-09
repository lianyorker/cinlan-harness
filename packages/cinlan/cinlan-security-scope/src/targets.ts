/**
 * Target vocabulary of the authorization-scope guard: how one grant `targets`
 * entry is classified, how one tool target is parsed, and when an entry covers
 * a target.
 *
 * Matching is deliberately narrow, because authorization must not widen by
 * accident:
 *
 * - An entry is an exact IPv4 or IPv6 address, a CIDR block whose address and
 *   target share a family, or a domain name. A leading `*.` makes a domain
 *   entry match every name strictly below it (`*.example.com` covers
 *   `a.example.com` and `a.b.example.com`, but neither `example.com` nor
 *   `notexample.com`).
 * - Domain comparison lowercases both sides and drops one trailing dot. Labels
 *   are ASCII letters, digits, and hyphens; an internationalized name must be
 *   written in its punycode form.
 * - An address entry covers only an address target of the same family, and a
 *   domain entry covers only a domain target; `::ffff:1.2.3.4` is an IPv6
 *   address and never matches the IPv4 entry `1.2.3.4`.
 * - A target that is not a bare host — a URL, a `host:port` pair, an address
 *   with a zone identifier — parses to nothing and therefore matches no entry.
 *
 * @module @cinlan/clh-cinlan-security-scope/src/targets
 */

import { isIP } from 'node:net'
import { assertNever } from '@cinlan/clh-util-values'

/** One parsed host: an IP address or a domain name. */
export type Host =
  | { readonly kind: 'ip'; readonly bytes: Uint8Array }
  | { readonly kind: 'domain'; readonly name: string }

/** One validated `targets` entry of a grant. */
export type TargetEntry =
  | Host
  | { readonly kind: 'cidr'; readonly bytes: Uint8Array; readonly prefix: number }
  | { readonly kind: 'domain-wildcard'; readonly suffix: string }

/** Bytes of an IPv4 address; the caller has already proved `isIP` accepts the text. */
function ipv4Bytes(value: string): Uint8Array {
  return Uint8Array.from(value.split('.'), part => Number(part))
}

/** Split one colon-separated run of IPv6 groups; an empty run has no groups. */
function splitGroups(text: string): string[] {
  return text === '' ? [] : text.split(':')
}

/** Write one 16-bit group at `offset`. */
function writeGroup(bytes: Uint8Array, offset: number, group: string): void {
  const value = Number.parseInt(group, 16)
  bytes[offset] = value >> 8
  bytes[offset + 1] = value & 0xff
}

/**
 * Bytes of an IPv6 address, including the dotted-IPv4 tail form. The caller
 * has already proved `isIP` accepts the text.
 * @param value - the address text without a zone identifier.
 * @returns the 16 address bytes, or undefined when the text cannot be laid out.
 */
function ipv6Bytes(value: string): Uint8Array | undefined {
  let text = value
  let tail: number[] = []
  const lastColon = text.lastIndexOf(':')
  const dotted = text.slice(lastColon + 1)
  if (dotted.includes('.')) {
    // The dotted tail is two groups; `0:0` keeps the group count while the real bytes are written last.
    tail = [...ipv4Bytes(dotted)]
    text = text.slice(0, lastColon + 1) + '0:0'
  }
  const halves = text.split('::')
  if (halves.length > 2) return undefined
  const head = splitGroups(halves[0] ?? '')
  const rest = halves.length === 2 ? splitGroups(halves[1] ?? '') : []
  const compressed = halves.length === 2
  if (compressed ? head.length + rest.length >= 8 : head.length !== 8) return undefined
  const bytes = new Uint8Array(16)
  let offset = 0
  for (const group of head) {
    writeGroup(bytes, offset, group)
    offset += 2
  }
  if (compressed) offset = 16 - rest.length * 2
  for (const group of rest) {
    writeGroup(bytes, offset, group)
    offset += 2
  }
  if (tail.length === 4) bytes.set(tail, 12)
  return bytes
}

/**
 * Bytes of an IP address.
 * @param value - candidate address text.
 * @returns 4 or 16 bytes, or undefined when the text is not a plain IPv4 or IPv6 address.
 */
function ipBytes(value: string): Uint8Array | undefined {
  // A zone identifier names a local interface, not a routable target, so such text is no address here.
  if (value.includes('%')) return undefined
  const version = isIP(value)
  if (version === 4) return ipv4Bytes(value)
  if (version === 6) return ipv6Bytes(value)
  return undefined
}

/** Lowercase one domain name and drop a single trailing dot, so both sides compare in one form. */
function normalizeDomain(value: string): string {
  const lower = value.toLowerCase()
  return lower.endsWith('.') ? lower.slice(0, -1) : lower
}

/** Whether every label is 1-63 ASCII letters, digits, or interior hyphens, within the 253-character limit. */
function isDomainName(name: string): boolean {
  if (name.length === 0 || name.length > 253) return false
  return name.split('.').every(label =>
    label.length > 0 && label.length <= 63 && /^[a-z0-9-]+$/.test(label)
    && !label.startsWith('-') && !label.endsWith('-'))
}

/**
 * Classify one grant `targets` entry.
 * @param value - the entry text as the record carries it.
 * @returns the parsed entry, or undefined when the entry is not an address, a CIDR block, or a domain name.
 */
export function parseTargetEntry(value: string): TargetEntry | undefined {
  const slash = value.indexOf('/')
  if (slash >= 0) {
    const bytes = ipBytes(value.slice(0, slash))
    const prefixText = value.slice(slash + 1)
    if (bytes === undefined || !/^(?:0|[1-9]\d{0,2})$/.test(prefixText)) return undefined
    const prefix = Number(prefixText)
    if (prefix > bytes.length * 8) return undefined
    return { kind: 'cidr', bytes, prefix }
  }
  const bytes = ipBytes(value)
  if (bytes !== undefined) return { kind: 'ip', bytes }
  if (value.startsWith('*.')) {
    const suffix = normalizeDomain(value.slice(2))
    return isDomainName(suffix) ? { kind: 'domain-wildcard', suffix } : undefined
  }
  const name = normalizeDomain(value)
  return isDomainName(name) ? { kind: 'domain', name } : undefined
}

/**
 * Parse one tool target.
 * @param value - the target text the tool call carried.
 * @returns the parsed host, or undefined when the text is not a bare IP address or domain name.
 */
export function parseHost(value: string): Host | undefined {
  const bytes = ipBytes(value)
  if (bytes !== undefined) return { kind: 'ip', bytes }
  const name = normalizeDomain(value)
  return isDomainName(name) ? { kind: 'domain', name } : undefined
}

/** The bits of byte `index` that a prefix of `prefix` bits keeps. */
function prefixMask(index: number, prefix: number): number {
  const bits = prefix - index * 8
  if (bits >= 8) return 0xff
  if (bits <= 0) return 0
  return (0xff << (8 - bits)) & 0xff
}

/** Whether the first `prefix` bits of two equal-length addresses are identical. */
function sharesPrefix(network: Uint8Array, prefix: number, address: Uint8Array): boolean {
  if (network.length !== address.length) return false
  for (let index = 0; index < network.length; index += 1) {
    if (((network[index] ?? 0) ^ (address[index] ?? 0)) & prefixMask(index, prefix)) return false
  }
  return true
}

/**
 * Whether one grant entry covers one parsed target.
 * @param entry - a validated grant `targets` entry.
 * @param host - the parsed tool target.
 * @returns true only when the entry names the target itself or a block or domain that contains it.
 */
export function covers(entry: TargetEntry, host: Host): boolean {
  switch (entry.kind) {
    case 'ip':
      return host.kind === 'ip' && sharesPrefix(entry.bytes, entry.bytes.length * 8, host.bytes)
    case 'cidr':
      return host.kind === 'ip' && sharesPrefix(entry.bytes, entry.prefix, host.bytes)
    case 'domain':
      return host.kind === 'domain' && entry.name === host.name
    case 'domain-wildcard':
      return host.kind === 'domain' && host.name.endsWith('.' + entry.suffix)
    default:
      return assertNever(entry, 'grant target entry')
  }
}
