/**
 * Wire and durable types of the redaction Host service: its settings, the
 * per-request records it stores in the Session log, the daily summaries, and
 * the answers of the `redaction` Remote namespace. Everything here is
 * JSON-serializable by construction; no type carries a redacted value.
 *
 * Type-only module: it holds no runtime code.
 *
 * @module @cinlan/clh-cinlan-redaction/types
 */

import type {} from '@cinlan/clh-session/types'
import type {} from '@cinlan/clh-typert-protocol'
import type { JsonValue } from '@cinlan/clh-util-values'

/** What a match does to the request: replace it, send it unchanged and record it, or refuse the request. */
export type RedactionAction = 'redact' | 'warn' | 'block'

/** Which finder produced a match: a built-in rule, a keyword, or a custom rule. */
export type RedactionFinder = 'rule' | 'word' | 'custom'

/** One user-defined rule: a literal prefix followed by a value run, or a regular expression. */
export interface RedactionCustomRule {
  /** Placeholder kind name of this rule's matches; letters, digits, and underscores. */
  readonly kind: string
  /** Literal text a match must start with. */
  readonly prefix?: string
  /** JavaScript regular expression source; a match is its whole match. */
  readonly regex?: string
}

/** Per-kind switches below the personal-data master switch. */
export interface RedactionPersonalKinds {
  /** Email addresses. */
  readonly EMAIL: boolean
  /** Mainland China mobile numbers. */
  readonly PHONE: boolean
  /** Mainland China identity card numbers, by checksum. */
  readonly ID_CARD: boolean
  /** Bank card numbers, by Luhn checksum. */
  readonly BANK_CARD: boolean
  /** US social security numbers. */
  readonly ssn: boolean
  /** Passport numbers after the word that names them. */
  readonly passport: boolean
  /** International bank account numbers, by checksum. */
  readonly iban: boolean
  /** Dates after the words that name a birthday. */
  readonly birthday: boolean
  /** MAC addresses. */
  readonly mac: boolean
  /** Serial numbers after the words that name them. */
  readonly serial: boolean
  /** User names inside home-folder paths. */
  readonly home: boolean
  /** User and host names of shell prompts, SSH targets, and connection files. */
  readonly userhost: boolean
  /** Public IP addresses. */
  readonly ip: boolean
  /** Cloud storage bucket names. */
  readonly bucket: boolean
}

/** The complete redaction configuration as the Settings page reads and writes it. */
export interface RedactionSettings {
  /** Master switch for secrets: private keys, API keys, tokens, and passwords. */
  readonly secrets: boolean
  /** Master switch for personal data; the kinds below select its members. */
  readonly personal: boolean
  /** Per-kind switches below the personal-data master switch. */
  readonly kinds: RedactionPersonalKinds
  /** Keywords the user named; each match becomes one placeholder. */
  readonly words: readonly string[]
  /** Match keywords regardless of letter case. */
  readonly wordsAnyCase: boolean
  /** Match keywords only as whole words. */
  readonly wordsWhole: boolean
  /** User-defined prefix and regular-expression rules. */
  readonly rules: readonly RedactionCustomRule[]
  /**
   * Values that always pass unchanged: a literal value, or a pattern written as
   * `/…/` with optional trailing `i` flags.
   */
  readonly allow: readonly string[]
  /** Per-kind action; a kind absent here redacts. */
  readonly actions: Readonly<Record<string, RedactionAction>>
}

/** One value found in a request field. It carries no value text: `head` holds at most three masked characters. */
export interface RedactionHit {
  /** Placeholder kind name of the match. */
  readonly kind: string
  /** Finder that produced the match. */
  readonly by: RedactionFinder
  /** Placeholder the value became, or would have become under a non-redacting action. */
  readonly placeholder: string
  /** Action configured for the kind. */
  readonly action: RedactionAction
  /** First characters of the value with all but the first replaced by `*`, at most three characters. */
  readonly head: string
  /** Length of the value in Unicode code points. */
  readonly len: number
}

/** One value found in one text, with how many times it appeared there. */
export interface RedactionFieldHit extends RedactionHit {
  /** Occurrences of the value in the text. */
  readonly count: number
}

/** One value found in one request field, with the field path and how many times it appeared there. */
export interface RedactionRequestHit extends RedactionHit {
  /** Path of the request field, such as `messages[3].content[0].text` or `tools[0].description`. */
  readonly path: string
  /** Occurrences of the value in that field. */
  readonly count: number
  /**
   * At most 24 characters of the rewritten field before and after the first occurrence of the value's placeholder;
   * absent in a record written before excerpts.
   */
  readonly context?: string
}

/** An excerpt of one rewritten request field, cut from the rewritten text around its placeholders. */
export interface RedactionFieldExcerpt {
  /** Path of the request field the excerpt was cut from. */
  readonly path: string
  /** Rewritten text around the placeholders, at most 600 Unicode code points; it holds placeholders and never a redacted value. */
  readonly text: string
}

/**
 * The record of one rewritten or hit-bearing model request, stored in the Session log as the
 * `plugin:cinlan-redaction/request` plugin record. It never stores a redacted value.
 */
export interface RedactionRequestRecord {
  /** Record layout version; a reader refuses other versions. */
  readonly v: 1
  /** Random identifier that names this record within its Session. */
  readonly id: string
  /** ISO 8601 time of the request. */
  readonly time: string
  /** Turn the request ran in; null when the Session log names none before it. */
  readonly turn: number | null
  /** Step of that turn; null when the Session log names none before it. */
  readonly step: number | null
  /** Provider route of the request. */
  readonly provider: string
  /** Model of the request. */
  readonly model: string
  /** Declared purpose of an auxiliary request; absent for an ordinary conversation request. */
  readonly purpose?: string
  /** Fingerprint of the rule set in force. */
  readonly fingerprint: string
  /** Number of distinct values found. */
  readonly values: number
  /** Number of replaced occurrences. */
  readonly replaced: number
  /** Number of occurrences sent unchanged under the warn action. */
  readonly warned: number
  /** Number of occurrences that refused the request under the block action. */
  readonly blocked: number
  /** Milliseconds spent scanning and rewriting the request. */
  readonly tookMs: number
  /** One entry per distinct value and field. */
  readonly hits: readonly RedactionRequestHit[]
  /** Excerpts of the rewritten fields; absent in a record written before excerpts. */
  readonly excerpts?: readonly RedactionFieldExcerpt[]
}

/** One request record without its hit details, as a record list returns it. */
export interface RedactionRequestSummary {
  /** Random identifier that names this record within its Session. */
  readonly id: string
  /** ISO 8601 time of the request. */
  readonly time: string
  /** Turn the request ran in; null when the Session log names none before it. */
  readonly turn: number | null
  /** Step of that turn; null when the Session log names none before it. */
  readonly step: number | null
  /** Provider route of the request. */
  readonly provider: string
  /** Model of the request. */
  readonly model: string
  /** Declared purpose of an auxiliary request; absent for an ordinary conversation request. */
  readonly purpose?: string
  /** Fingerprint of the rule set in force. */
  readonly fingerprint: string
  /** Number of distinct values found. */
  readonly values: number
  /** Number of replaced occurrences. */
  readonly replaced: number
  /** Number of occurrences sent unchanged under the warn action. */
  readonly warned: number
  /** Number of occurrences that refused the request under the block action. */
  readonly blocked: number
  /** Milliseconds spent scanning and rewriting the request. */
  readonly tookMs: number
}

/** Request counts of one calendar day in local time; none of its numbers identifies a value. */
export interface RedactionDaySummary {
  /** Day as `YYYY-MM-DD`. */
  readonly day: string
  /** Requests with at least one match. */
  readonly requests: number
  /** Replaced occurrences. */
  readonly replaced: number
  /** Occurrences sent unchanged under the warn action. */
  readonly warned: number
  /** Occurrences that refused their request under the block action. */
  readonly blocked: number
  /** Occurrences per placeholder kind. */
  readonly byKind: Readonly<Record<string, number>>
  /** Twenty-four occurrence counts, indexed by local hour. */
  readonly byHour: readonly number[]
}

/** One settings edit: the path of one field below the settings root and its next value. */
export interface RedactionSettingChange {
  /** Field path, such as `["secrets"]` or `["words", "0"]`. */
  readonly path: readonly string[]
  /** Next JSON value of the field; `null` removes an array element. */
  readonly value: JsonValue
}

/** What `describe()` answers: the settings in force, their identity, and the last seven days. */
export interface RedactionDescribe {
  /** Settings in force for the next request. */
  readonly settings: RedactionSettings
  /** Revision of the plugin's settings form; pass it back to `update()`. */
  readonly revision: number
  /** Whether redaction acts on requests at all. */
  readonly enabled: boolean
  /** Fingerprint of the rule set the settings resolve to. */
  readonly fingerprint: string
  /** Whether the placeholder key is stored under the Harness home; false means placeholders change after a restart. */
  readonly placeholderKeyReady: boolean
  /** One entry per day of the last seven days with a summary file, oldest first. */
  readonly summary: readonly RedactionDaySummary[]
}

/** What `update()` answers after it persisted the edits. */
export interface RedactionUpdateResult {
  /** Settings in force after the edits. */
  readonly settings: RedactionSettings
  /** Revision of the settings form after the edits. */
  readonly revision: number
  /** Fingerprint of the rule set the settings resolve to. */
  readonly fingerprint: string
  /** Whether redaction acts on requests at all. */
  readonly enabled: boolean
}

/** What `preview()` answers for one text. */
export interface RedactionPreview {
  /** Text with every redacting match replaced by its placeholder. */
  readonly text: string
  /** Number of replaced occurrences. */
  readonly replaced: number
  /** One entry per distinct value, in order of first appearance. */
  readonly hits: readonly RedactionHit[]
}

declare module '@cinlan/clh-session/types' {
  interface PluginRecordMap {
    /**
     * The record of one rewritten or hit-bearing model request: its rule fingerprint and
     * per-value details without any redacted value.
     */
    'plugin:cinlan-redaction/request': import('./types.ts').RedactionRequestRecord
  }
}

declare module '@cinlan/clh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** A service or Session the call needs is not available in this composition. */
    'redaction/service-unavailable': { readonly service: string }
    /** No Session has the id the call named. */
    'redaction/unknown-session': { readonly sessionId: string }
    /** No record of the named Session has the id the call named. */
    'redaction/unknown-request': { readonly requestId: string }
    /** Another write moved the settings past the revision an edit carried. */
    'redaction/revision-conflict': { readonly expected: number; readonly actual: number }
    /** The edits are not usable: an unknown path, a bad value, or an invalid rule. */
    'redaction/invalid-request': { readonly detail: string }
    /** The stored log or the summary files could not be read or written. */
    'redaction/failed': { readonly detail: string }
  }
}
