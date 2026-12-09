/**
 * Deterministic redaction of the free text the evidence ledger stores. Every
 * value passes through here before it is written: hosts, ports, account names,
 * tokens, and hashes become the placeholders the engagement discipline fixes
 * (`.devin/rules/渗透作战纪律（pentagi 提炼）.md:33`), a deployment adds its own
 * rules, and a value that still looks like a credential afterwards is withheld
 * whole instead of being stored.
 *
 * The function is pure: the same text and the same rules always produce the
 * same output, and nothing outside the arguments is read.
 *
 * @module @cinlan/clh-cinlan-security-evidence/src/redact
 */

import { isIP } from 'node:net'
import { SecurityEvidenceError } from './errors.ts'

/** The placeholder that replaces a whole value whose credential shape survived redaction. */
export const WITHHELD = '{redacted}'

/** One deployment-declared rule: a regular expression source and the placeholder that replaces every match. */
export interface RedactRule {
  /** Regular expression source, compiled with the global and unicode flags. */
  readonly pattern: string
  /** Text that replaces every match; it is inserted literally. */
  readonly placeholder: string
}

/** One compiled deployment rule. */
export interface CompiledRedactRule {
  /** The compiled expression. */
  readonly pattern: RegExp
  /** Text that replaces every match. */
  readonly placeholder: string
}

/** What redaction did to one value. */
export interface Redaction {
  /** The text to store: the redacted value, or {@link WITHHELD} when the value was withheld. */
  readonly text: string
  /** Whether any rule replaced something in the value. */
  readonly redacted: boolean
  /** Whether a credential shape survived redaction, so the whole value was withheld. */
  readonly withheld: boolean
}

/** One built-in rule whose matches get a fixed replacement text. */
interface TextRule {
  readonly pattern: RegExp
  readonly replacement: string
}

/** One built-in rule whose replacement depends on the match. */
interface FunctionRule {
  readonly pattern: RegExp
  readonly replacement: (match: string, ...groups: string[]) => string
}

/** An IPv4 address that stands alone as a token. */
const IPV4 = /(?<![\w.])((?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?![\w.])/g

/** A token that may be an IPv6 address; `isIP` decides, so a time such as `12:34:56` is left alone. */
const IPV6_CANDIDATE = /(?<![\w:])[0-9a-f:]{2,45}(?![\w:])/gi

/**
 * A domain name that starts a token: a name inside a path keeps its file
 * extension, because a path segment is preceded by `/`.
 */
const DOMAIN = /(?<![\w.\-/])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}\.?(?![\w\-])/gi

/**
 * The authority host of a URL: a bracketed IPv6 address, an unbracketed
 * candidate that holds a colon and runs to the end of the authority, or a host
 * that stops at the first colon. A closing parenthesis ends the authority, so a
 * URL inside a markdown link keeps its `)`.
 */
const URL_HOST_SOURCE = String.raw`\[[0-9a-f:.]+\]|[^\s/?#@{}\[\])]*:[^\s/?#@{}\[\])]*|[^\s/:@?#{}\[\])]+`

/**
 * The authority host right after `scheme://`. The domain rule cannot see it,
 * because a host there is preceded by `/`, which the domain rule reads as a
 * path segment.
 */
const URL_HOST = new RegExp(String.raw`(\b[a-z][a-z0-9+.-]*:\/\/)(${URL_HOST_SOURCE})`, 'gi')

/**
 * The authority host of a protocol-relative URL, which carries no scheme. The
 * lookbehind keeps it from overlapping the `scheme://` form and from reading
 * the second and third slash of `file:///` as a protocol-relative URL, which
 * the lookahead rules out as well.
 */
const PROTOCOL_RELATIVE_HOST = new RegExp(String.raw`(?<![\w:/])\/\/(?!\/)(${URL_HOST_SOURCE})`, 'gi')

/**
 * The host of a UNC path, which carries no scheme: two backslashes, then the
 * host up to the first character a Windows path component cannot hold. A single
 * backslash escape such as `\n` is not a UNC path.
 */
const UNC_HOST = /(?<![\w])\\\\([^\s\\/:*?"<>|{}]+)/g

/**
 * A bracketed host with its optional port: the bracket content is replaced
 * whole, so a zone identifier or an IPv4-mapped address leaves nothing behind.
 */
const BRACKETED_HOST = /\[([^\]\s]+)\](?::(\d{1,5})(?![\d:]))?/g

/**
 * The host placeholder for the authority of a URL.
 * @param host - the host the expression matched, bracketed when it is IPv6.
 * @returns the address placeholder for an IP host, and the domain placeholder otherwise.
 */
function urlHost(host: string): string {
  const address = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host
  if (isIP(address) === 6) return '{target_ip}'
  // `host:port` is not an address: only the host is replaced, and the digits stay for the port rules.
  const colon = address.indexOf(':')
  const name = colon === -1 ? address : address.slice(0, colon)
  if (name === '') return host
  return (isIP(name) ? '{target_ip}' : '{target_domain}') + address.slice(name.length)
}

/**
 * The port placeholder when the number is a port, and the number itself otherwise.
 * @param value - the digits the expression matched.
 * @returns the placeholder or the unchanged digits.
 */
function port(value: string): string {
  const number = Number(value)
  return Number.isInteger(number) && number >= 1 && number <= 65535 ? '{port}' : value
}

/**
 * The bracketed IPv6 host of a URL, with its port when the authority carries
 * one. The whole bracket content becomes the address placeholder, so a zone
 * identifier such as `%25eth0` and an IPv4-mapped form such as
 * `::ffff:10.0.0.5` leave nothing behind.
 * @param match - the whole match, brackets and port included.
 * @param inner - the content between the brackets.
 * @param digits - the port digits, when the match carries a port.
 * @returns the placeholder host, and the match itself when the content is not an IPv6 address.
 */
function bracketedHost(match: string, inner: string, digits?: string): string {
  if (isIP(inner.replace(/%.*$/, '')) !== 6) return match
  return '[{target_ip}]' + (digits === undefined ? '' : ':' + port(digits))
}

/** The built-in rules with a fixed replacement, applied in this order. */
const BUILT_IN_TEXT: readonly TextRule[] = [
  { pattern: /(\b[a-z][a-z0-9+.-]*:\/\/)([^\s/:@]+):([^\s/@]+)@/giu, replacement: '$1{username}:{password}@' },
  { pattern: /(^|[\s"'`([<,=])((?!(?:mailto|tel|urn|data|file):)[^\s/:@"'`]+):([^\s/@"'`]+)@/gu, replacement: '$1{username}:{password}@' },
  { pattern: /\b(mailto:)[\w.%+-]+@/gi, replacement: '$1{username}@' },
  { pattern: /(?<![\w.%+:{}\-])[\w.%+-]+@(?=[\w-]+(?:\.[\w-]+)+)/g, replacement: '{username}@' },
  { pattern: /\b(Bearer)\s+[\w.~+/=-]{8,}/gi, replacement: '$1 {token}' },
  { pattern: /\b(api[_-]?key)\s*([=:])\s*["']?[\w.~+/=-]{8,}["']?/gi, replacement: '$1$2{api_key}' },
  { pattern: /\b((?:access|auth|refresh)[_-]?token|token)\s*([=:])\s*["']?[\w.~+/=-]{8,}["']?/gi, replacement: '$1$2{token}' },
  { pattern: /\b[a-f0-9]{32}:[a-f0-9]{32}\b/gi, replacement: '{hash}' },
  { pattern: /\$[156]\$[^\s:$]{1,16}\$[^\s:]{20,}/g, replacement: '{hash}' },
  { pattern: /\$2[abxy]\$\d{2}\$[./a-z0-9]{53}/gi, replacement: '{hash}' },
  { pattern: IPV4, replacement: '{target_ip}' },
  { pattern: DOMAIN, replacement: '{target_domain}' },
]

/** The built-in rules whose replacement depends on the match, applied after the fixed ones. */
const BUILT_IN_FUNCTION: readonly FunctionRule[] = [
  // After the credential rules, so `scheme://user:pass@host` keeps its host, and before the port rules.
  { pattern: URL_HOST, replacement: (_match, scheme: string, host: string) => scheme + urlHost(host) },
  { pattern: PROTOCOL_RELATIVE_HOST, replacement: (_match, host: string) => '//' + urlHost(host) },
  { pattern: UNC_HOST, replacement: (_match, host: string) => '\\\\' + (isIP(host) ? '{target_ip}' : '{target_domain}') },
  { pattern: IPV6_CANDIDATE, replacement: match => (isIP(match) === 6 ? '{target_ip}' : match) },
  { pattern: /(?<=\}):(\d{1,5})\b/g, replacement: (_match, digits: string) => ':' + port(digits) },
  {
    pattern: /(?<![\w.\-])([a-z][\w-]*|\{target_(?:ip|domain)\}):(\d{1,5})(?![\d:])/gi,
    replacement: (_match, host: string, digits: string) => `${host}:${port(digits)}`,
  },
  {
    pattern: /\b(port|端口)(\s*[:=]?\s*)(\d{1,5})\b/gi,
    replacement: (_match, label: string, between: string, digits: string) => `${label}${between}${port(digits)}`,
  },
]

/** A private key block, which no placeholder rule can describe. */
const PRIVATE_KEY = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/

/** The words that introduce a secret written as a key-value pair. */
const SECRET_KEY = '(?:pass(?:word|wd)?|secret|api[_-]?key|apikey|access[_-]?key|secret[_-]?key|private[_-]?key|'
  + '(?:auth|access|refresh)[_-]?token|token|credentials?|cookie|session[_-]?id|authorization)'

/** The words next to which a long hex or base64 run reads as a credential. */
const ENTROPY_KEY = '(?:pass(?:word|wd)?|secret|token|key|credential|hash|cookie|session|auth)'

/**
 * The credential shapes that withhold a whole value: a private key block, a
 * bearer or basic credential the token rules did not replace, a secret written
 * as a key-value pair, a long hex or base64 run next to a credential word, and
 * a JSON web token.
 */
const RESIDUAL: readonly RegExp[] = [
  PRIVATE_KEY,
  /\bBearer\s+(?!\{token\})\S+/i,
  new RegExp(`\\b${SECRET_KEY}\\s*[:=]\\s*(?!\\{)(?!<)(?!Bearer\\s)(?!Basic\\s)[^\\s,;"']+`, 'i'),
  new RegExp(`${ENTROPY_KEY}\\w*\\W{0,8}(?:[a-f0-9]{32,}|[\\w+/]{40,}={0,2})`, 'i'),
  /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/,
  /\bBasic\s+(?!\{)[\w+/]{16,}={0,2}/i,
]

/**
 * Compile the deployment-declared rules. An unusable expression or an empty
 * placeholder fails here, at load, instead of silently leaving text unredacted.
 * @param rules - the rules the deployment declared.
 * @returns the compiled rules, in declaration order.
 * @throws {SecurityEvidenceError} `SECURITY_EVIDENCE_REDACT_RULE_INVALID` when a rule cannot be compiled.
 */
export function compileRedactRules(rules: readonly RedactRule[]): readonly CompiledRedactRule[] {
  return rules.map((rule) => {
    if (rule.placeholder.trim().length === 0) {
      throw new SecurityEvidenceError(
        `cinlan-security-evidence: the redaction rule "${rule.pattern}" has an empty placeholder; every rule needs the text that replaces its matches.`,
        'SECURITY_EVIDENCE_REDACT_RULE_INVALID',
      )
    }
    try {
      return { pattern: new RegExp(rule.pattern, 'gu'), placeholder: rule.placeholder }
    } catch (error: unknown) {
      throw new SecurityEvidenceError(
        `cinlan-security-evidence: the redaction rule "${rule.pattern}" is not a usable regular expression.`,
        'SECURITY_EVIDENCE_REDACT_RULE_INVALID',
        { cause: error },
      )
    }
  })
}

/**
 * Redact one value.
 * @param value - the text the caller wants to store.
 * @param rules - the compiled deployment rules; the built-in rules always run.
 * @returns the text to store and what redaction did to the value.
 */
export function redactValue(value: string, rules: readonly CompiledRedactRule[] = []): Redaction {
  if (PRIVATE_KEY.test(value)) return { text: WITHHELD, redacted: true, withheld: true }
  let text = value
  let redacted = false
  // Before the fixed rules, so the IPv4 rule cannot take the tail of a bracketed address first.
  const bracketed = text.replace(BRACKETED_HOST, bracketedHost)
  if (bracketed !== text) {
    redacted = true
    text = bracketed
  }
  for (const rule of BUILT_IN_TEXT) {
    const next = text.replace(rule.pattern, rule.replacement)
    if (next !== text) {
      redacted = true
      text = next
    }
  }
  for (const rule of BUILT_IN_FUNCTION) {
    const next = text.replace(rule.pattern, rule.replacement)
    if (next !== text) {
      redacted = true
      text = next
    }
  }
  for (const rule of rules) {
    const next = text.replace(rule.pattern, () => rule.placeholder)
    if (next !== text) {
      redacted = true
      text = next
    }
  }
  if (RESIDUAL.some(shape => shape.test(text))) return { text: WITHHELD, redacted: true, withheld: true }
  return { text, redacted, withheld: false }
}
