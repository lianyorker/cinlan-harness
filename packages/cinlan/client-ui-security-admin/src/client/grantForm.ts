/**
 * Pure form logic of the authorization dialog: how one targets line becomes a
 * host, which fields the browser can judge before the owning service sees the
 * record, and how the two window fields become the record's window.
 *
 * The owning service stays the only authority over a record. Everything here
 * is an early hint: a line this module cannot read as a host is passed through
 * unchanged, so the service refuses it with its own reason, and the service
 * alone decides the record's size, its backend names, its advanced fields, and
 * whether the store accepts the write.
 */

import type { Grant } from '@cinlan/clh-cinlan-security-admin/types'
import type { CinlanSecurityAdminKey } from './locales.ts'

/** The instants a record's window holds. */
export type GrantWindow = NonNullable<Grant['window']>

/** What one targets line lost on its way to a host. */
export type IgnoredPart = 'scheme' | 'userinfo' | 'port' | 'path' | 'brackets'

/** The dropped parts in the order the dialog lists them. */
export const IGNORED_ORDER: readonly IgnoredPart[] = ['scheme', 'userinfo', 'port', 'path', 'brackets']

/** One non-empty line of the targets field, as the dialog reads it. */
export interface TargetLine {
  /** The line as typed, trimmed. */
  readonly raw: string
  /** The entry a save submits: the host, or the line itself when no host could be read. */
  readonly entry: string
  /** The parts of the line that are not part of the host; empty when the line named a host already. */
  readonly ignored: readonly IgnoredPart[]
  /** Whether the entry is an address, a CIDR block, or a domain name the grant vocabulary accepts. */
  readonly host: boolean
}

/** One field the browser can judge before the owning service sees the record. */
export type DraftField = 'id' | 'name' | 'targets' | 'actions' | 'window'

/** One problem the browser sees in a draft. */
export interface DraftProblem {
  /** The field that carries the problem. */
  readonly field: DraftField
  /** The dictionary key of the sentence the field shows. */
  readonly key: CinlanSecurityAdminKey
}

/** The draft fields the browser judges. */
export interface DraftInput {
  /** The record id field's value. */
  readonly id: string
  /** The name field's value. */
  readonly name: string
  /** The targets field's text, one entry per line. */
  readonly targets: string
  /** The action classes the operator selected. */
  readonly actions: readonly string[]
  /** The "valid from" field's value. */
  readonly from: string
  /** The "valid until" field's value. */
  readonly to: string
}

const IPV4 = /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/
const IPV6_GROUP = /^[0-9a-fA-F]{1,4}$/
const DOMAIN_LABEL = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i
const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i
const PORT = /^\d{1,5}$/
const CIDR_PREFIX = /^(?:0|[1-9]\d{0,2})$/

/**
 * The identity rule of a grant record, mirrored from the grant store: 1 to 64
 * characters of lowercase letters, digits, dots, underscores, or hyphens,
 * starting with a letter or a digit. The store stays the only authority; this
 * copy only tells the operator sooner.
 */
const GRANT_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/

/**
 * Whether the text is a domain name: every label is 1 to 63 letters, digits, or interior hyphens, within 253 characters.
 * @param value - candidate domain text.
 * @returns whether the text is a domain name.
 */
function isDomainName(value: string): boolean {
  if (value.length === 0 || value.length > 253) return false
  return value.split('.').every(label => label.length > 0 && label.length <= 63 && DOMAIN_LABEL.test(label))
}

/**
 * Whether the text is an IPv6 address without a zone identifier. The check is
 * deliberately narrower than the store's own parser: a text it does not accept
 * is passed through to the store, never rewritten.
 * @param value - candidate address text.
 * @returns whether the text lays out as an IPv6 address.
 */
function isIpv6(value: string): boolean {
  if (!value.includes(':') || value.includes('%')) return false
  if (!/^[0-9a-fA-F:.]+$/.test(value)) return false
  const halves = value.split('::')
  if (halves.length > 2) return false
  const head = halves[0] === '' ? [] : (halves[0] ?? '').split(':')
  const tail = halves.length === 2 && halves[1] !== '' ? (halves[1] ?? '').split(':') : []
  const groups = [...head, ...tail]
  const last = groups[groups.length - 1]
  const dotted = last !== undefined && last.includes('.')
  if (dotted && !IPV4.test(last)) return false
  const hex = dotted ? groups.slice(0, -1) : groups
  if (!hex.every(group => IPV6_GROUP.test(group))) return false
  // A dotted tail carries two groups; a compressed address must leave at least one group to `::`.
  const count = hex.length + (dotted ? 2 : 0)
  return halves.length === 2 ? count < 8 : count === 8
}

/**
 * Whether the text is an IPv4 or IPv6 address.
 * @param value - candidate address text.
 * @returns whether the text is an address.
 */
function isAddress(value: string): boolean {
  return IPV4.test(value) || isIpv6(value)
}

/**
 * Whether the text is one entry the grant vocabulary accepts: an address, a CIDR block, a domain name, or a wildcard domain.
 * @param value - candidate entry text.
 * @returns whether the text is such an entry.
 */
function isHost(value: string): boolean {
  const slash = value.indexOf('/')
  if (slash >= 0) {
    const address = value.slice(0, slash)
    const suffix = value.slice(slash + 1)
    return isAddress(address) && CIDR_PREFIX.test(suffix) && Number(suffix) <= (IPV4.test(address) ? 32 : 128)
  }
  if (isAddress(value)) return true
  if (value.startsWith('*.')) return isDomainName(value.slice(2))
  return isDomainName(value)
}

/**
 * Read one line of the targets field as a host.
 *
 * A URL (`scheme://host[:port]/path`) and a `host:port` pair both name a host
 * and lose everything that is not one; the wildcard prefix `*.` is kept
 * exactly as typed, and a line that names no host is returned unchanged so the
 * owning service refuses it with its own reason.
 * @param raw - one line as typed.
 * @returns the line's host entry and the parts that were dropped.
 */
export function readTargetLine(raw: string): TargetLine {
  const line = raw.trim()
  const ignored: IgnoredPart[] = []
  let rest = line
  const scheme = SCHEME.exec(rest)
  if (scheme !== null) {
    rest = rest.slice(scheme[0].length)
    ignored.push('scheme')
  }
  // A query or a fragment never belongs to a host.
  const cut = rest.search(/[?#]/)
  if (cut >= 0) {
    rest = rest.slice(0, cut)
    ignored.push('path')
  }
  const slash = rest.indexOf('/')
  if (slash >= 0) {
    const before = rest.slice(0, slash)
    const after = rest.slice(slash + 1)
    // Without a scheme, a CIDR block's prefix length stays with its address.
    const cidr = scheme === null && CIDR_PREFIX.test(after) && isAddress(before)
    if (!cidr) {
      rest = before
      if (!ignored.includes('path')) ignored.push('path')
    }
  }
  const at = rest.lastIndexOf('@')
  if (at >= 0) {
    rest = rest.slice(at + 1)
    ignored.push('userinfo')
  }
  if (rest.startsWith('[')) {
    const end = rest.indexOf(']')
    const after = end < 0 ? '' : rest.slice(end + 1)
    if (end > 0 && (after === '' || (after.startsWith(':') && PORT.test(after.slice(1))))) {
      rest = rest.slice(1, end)
      ignored.push('brackets')
      if (after !== '') ignored.push('port')
    }
  } else {
    const colon = rest.lastIndexOf(':')
    // An address with more than one colon is IPv6 without brackets, where a trailing number is part of the address.
    if (colon > 0 && !rest.slice(0, colon).includes(':') && PORT.test(rest.slice(colon + 1))) {
      rest = rest.slice(0, colon)
      ignored.push('port')
    }
  }
  if (rest === '' || !isHost(rest)) return { raw: line, entry: line, ignored: [], host: false }
  return { raw: line, entry: rest, ignored: IGNORED_ORDER.filter(part => ignored.includes(part)), host: true }
}

/**
 * Read the targets field's text as one entry per non-empty line.
 * @param text - the field's text.
 * @returns the lines in the order they were typed.
 */
export function readTargetLines(text: string): readonly TargetLine[] {
  return text.split('\n').map(line => readTargetLine(line)).filter(line => line.raw !== '')
}

/**
 * The record identity rule, for a field hint.
 * @param id - the id field's value.
 * @returns whether the id is one the grant store accepts.
 */
export function isGrantId(id: string): boolean {
  return GRANT_ID.test(id.trim())
}

/**
 * Judge a draft's fields the browser can judge. The owning service still
 * validates the whole record: the size limit, the backend names, the advanced
 * fields, and the store's own writability are its alone.
 * @param draft - the draft's fields.
 * @returns one problem per field that is not in order, in field order.
 */
export function validateDraft(draft: DraftInput): readonly DraftProblem[] {
  const problems: DraftProblem[] = []
  if (draft.id.trim() === '') problems.push({ field: 'id', key: 'grants.form.id.required' })
  else if (!GRANT_ID.test(draft.id.trim())) problems.push({ field: 'id', key: 'grants.form.id.invalid' })
  if (draft.name.trim() === '') problems.push({ field: 'name', key: 'grants.form.name.required' })
  if (readTargetLines(draft.targets).length === 0) problems.push({ field: 'targets', key: 'grants.form.targets.required' })
  if (draft.actions.length === 0) problems.push({ field: 'actions', key: 'grants.form.actions.required' })
  const from = draft.from.trim()
  const to = draft.to.trim()
  if ((from === '') !== (to === '')) {
    problems.push({ field: 'window', key: 'grants.form.window.half' })
  } else if (from !== '') {
    const fromAt = new Date(from).getTime()
    const toAt = new Date(to).getTime()
    if (Number.isNaN(fromAt) || Number.isNaN(toAt)) problems.push({ field: 'window', key: 'grants.form.window.unparsable' })
    else if (fromAt >= toAt) problems.push({ field: 'window', key: 'grants.form.window.order' })
  }
  return problems
}

/**
 * The window the two fields declare.
 * @param from - the "valid from" field's value.
 * @param to - the "valid until" field's value.
 * @returns the two instants, or undefined when both fields are empty, which is a record that stays valid until it is removed.
 */
export function windowOf(from: string, to: string): GrantWindow | undefined {
  if (from.trim() === '' && to.trim() === '') return undefined
  return { from: new Date(from.trim()).toISOString(), to: new Date(to.trim()).toISOString() }
}

/**
 * One instant as a datetime field's value, or the text itself when it is not an instant.
 * @param instant - the instant to write.
 * @returns the field value in the operator's local time.
 */
export function localInstant(instant: string): string {
  const at = new Date(instant)
  if (Number.isNaN(at.getTime())) return instant
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}T${pad(at.getHours())}:${pad(at.getMinutes())}`
}

/**
 * The window of a record that expires thirty days from now.
 * @param now - the instant the window starts at.
 * @returns the two field values.
 */
export function thirtyDayWindow(now: Date): { readonly from: string; readonly to: string } {
  const end = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
  return { from: localInstant(now.toISOString()), to: localInstant(end.toISOString()) }
}
