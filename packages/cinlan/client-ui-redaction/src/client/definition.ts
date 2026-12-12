/**
 * Shared identity and injected faces of the redaction browser surfaces: the
 * ids of the settings section and the right-column tab, the kinds the settings
 * section lists, and the Remote calls each surface reads or writes.
 *
 * @module @cinlan/clh-client-ui-redaction/src/client/definition
 */

import type { ObservableSnapshot } from '@cinlan/clh-client-store'
import type { TranslateNS } from '@cinlan/clh-client-locale/client'
import type {
  RedactionAction, RedactionCustomRule, RedactionDescribe, RedactionPreview, RedactionRequestRecord, RedactionRequestSummary,
  RedactionSettingChange, RedactionUpdateResult,
} from '@cinlan/clh-cinlan-redaction/types'
import type { CinlanRedactionKey, NS } from './locales.ts'

/** Id of the `settings.section` entry of the redaction settings. */
export const SETTINGS_SECTION_ID = 'redaction'

/** Implementation identity of the right-column tab, and the key its body registers under. */
export const TAB_ID = '@cinlan/clh-client-ui-redaction/tab'

/** Tab kind the right-column tab opens as. */
export const TAB_KIND = 'redaction'

/** Characters of the rule fingerprint the surfaces show. */
export const SHOWN_FINGERPRINT = 8

/** Most request records the right-column tab lists. */
export const LISTED_REQUESTS = 50

/** One group of kinds that share an action chooser heading. */
export interface ActionKindGroup {
  /** Dictionary key of the group heading. */
  readonly group: CinlanRedactionKey
  /** Placeholder kind names of the group, in display order. */
  readonly kinds: readonly string[]
}

/** Personal-data kind switches, in the order the settings section lists them. */
export const PERSONAL_KINDS: readonly (
  'EMAIL' | 'PHONE' | 'ID_CARD' | 'BANK_CARD' | 'ssn' | 'passport' | 'iban' | 'birthday' | 'mac' | 'serial'
  | 'home' | 'userhost' | 'ip' | 'bucket'
)[] = ['EMAIL', 'PHONE', 'ID_CARD', 'BANK_CARD', 'ssn', 'passport', 'iban', 'birthday', 'mac', 'serial', 'home', 'userhost', 'ip', 'bucket']

/** Kinds that often misjudge in a penetration-testing session; the settings section notes it beside them. */
export const PENETRATION_TEST_KINDS: ReadonlySet<string> = new Set(['userhost', 'ip'])

/** Placeholder kind names with a per-kind action, grouped under one heading each. */
export const ACTION_KIND_GROUPS: readonly ActionKindGroup[] = [
  { group: 'groups.secrets', kinds: ['PRIVATE_KEY', 'API_KEY', 'TOKEN', 'SECRET', 'PASSWORD', 'SEED_PHRASE'] },
  { group: 'groups.personal', kinds: ['EMAIL', 'PHONE', 'ID_CARD', 'BANK_CARD', 'SSN', 'PASSPORT', 'IBAN', 'BIRTHDAY', 'MAC', 'SERIAL'] },
  { group: 'groups.other', kinds: ['USERNAME', 'HOSTNAME', 'USERHOST', 'IP', 'BUCKET', 'WORD'] },
]

/** The actions a kind can take, in the order the chooser lists them. */
export const ACTIONS: readonly RedactionAction[] = ['redact', 'warn', 'block']

/** Dictionary key of each built-in kind name. */
export const KIND_LABEL: Readonly<Record<string, CinlanRedactionKey>> = {
  EMAIL: 'kind.EMAIL', PHONE: 'kind.PHONE', ID_CARD: 'kind.ID_CARD', BANK_CARD: 'kind.BANK_CARD',
  ssn: 'kind.ssn', passport: 'kind.passport', iban: 'kind.iban', birthday: 'kind.birthday', mac: 'kind.mac', serial: 'kind.serial',
  home: 'kind.home', userhost: 'kind.userhost', ip: 'kind.ip', bucket: 'kind.bucket',
  PRIVATE_KEY: 'kind.PRIVATE_KEY', API_KEY: 'kind.API_KEY', TOKEN: 'kind.TOKEN', SECRET: 'kind.SECRET', PASSWORD: 'kind.PASSWORD',
  SEED_PHRASE: 'kind.SEED_PHRASE',
  USERNAME: 'kind.USERNAME', HOSTNAME: 'kind.HOSTNAME', USERHOST: 'kind.USERHOST', WORD: 'kind.WORD',
}

/** Dictionary key of each action label. */
export const ACTION_LABEL: Readonly<Record<RedactionAction, CinlanRedactionKey>> = {
  redact: 'action.redact', warn: 'action.warn', block: 'action.block',
}

/**
 * Name one placeholder kind as the surfaces show it: the localized built-in name, or the kind name of a custom rule.
 * @param t - namespace-bound translate.
 * @param kind - placeholder kind name.
 * @returns the kind name for display.
 */
export function kindLabel(t: TranslateNS<typeof NS>, kind: string): string {
  const key = KIND_LABEL[kind]
  return key === undefined ? kind : t(key)
}

/** Why one Remote call of the redaction namespace failed. */
export type RedactionFailure = 'invalid' | 'conflict' | 'unavailable' | 'failed'

/** A refused Remote call of the redaction namespace, with the reason the owning service gave. */
export class RedactionCallError extends Error {
  override name = 'RedactionCallError'

  /**
   * @param failure - the kind of refusal.
   * @param message - the owning service's own reason.
   */
  constructor(readonly failure: RedactionFailure, message: string) {
    super(message)
  }
}

/** Remote calls of the settings section. */
export interface RedactionSettingsInjected {
  /** Read the settings in force, their revision, and the summaries of the last seven days. */
  readonly describe: () => Promise<RedactionDescribe>
  /** Write field edits under the revision `describe()` answered. */
  readonly update: (changes: readonly RedactionSettingChange[], revision: number) => Promise<RedactionUpdateResult>
  /** Rewrite one text with the settings in force, without recording a request. */
  readonly preview: (text: string) => Promise<RedactionPreview>
}

/** Remote calls and session facts of the right-column tab. */
export interface RedactionTabInjected {
  readonly hooks: {
    /** Count of session notifications seen so far; the tab reads again whenever it moves. */
    readonly activity: ObservableSnapshot<number>
  }
  /** Read the settings in force, to tell whether redaction is enabled and which rule version applies. */
  readonly describe: () => Promise<RedactionDescribe>
  /** List the request records of one Session, newest first. */
  readonly listRequests: (sessionId: string, limit: number) => Promise<readonly RedactionRequestSummary[]>
  /** Read one request record with its hit details. */
  readonly getRequest: (sessionId: string, requestId: string) => Promise<RedactionRequestRecord>
  /** Format one ISO 8601 time for display in the active language. */
  readonly formatTime: (iso: string) => string
}

/** One custom rule as its editor holds it while the person edits it. */
export interface RuleDraft {
  readonly kind: string
  readonly prefix: string
  readonly regex: string
}

/**
 * Put one custom rule into the editor's form.
 * @param rule - the stored rule.
 * @returns the editable form of the rule.
 */
export function draftOf(rule: RedactionCustomRule): RuleDraft {
  return { kind: rule.kind, prefix: rule.prefix ?? '', regex: rule.regex ?? '' }
}

/**
 * Put the editor's form back into stored rules; a row without a kind name is dropped, and an empty field is omitted.
 * @param drafts - the edited rows.
 * @returns the rules to store.
 */
export function rulesOf(drafts: readonly RuleDraft[]): RedactionCustomRule[] {
  const rules: RedactionCustomRule[] = []
  for (const draft of drafts) {
    const kind = draft.kind.trim()
    if (kind === '') continue
    const prefix = draft.prefix.trim()
    const regex = draft.regex.trim()
    rules.push({ kind, ...prefix === '' ? {} : { prefix }, ...regex === '' ? {} : { regex } })
  }
  return rules
}
