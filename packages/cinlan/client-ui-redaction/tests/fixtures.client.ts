/**
 * Values the redaction browser specs render with: the settings as the service
 * answers them, one update answer, one preview answer, and the request
 * records of one Session.
 */

import type {
  RedactionDescribe, RedactionPersonalKinds, RedactionPreview, RedactionRequestRecord, RedactionRequestSummary,
  RedactionSettings, RedactionUpdateResult,
} from '@cinlan/clh-cinlan-redaction/types'

/** Every personal-data kind switched off. */
export const KINDS_OFF: RedactionPersonalKinds = {
  EMAIL: false, PHONE: false, ID_CARD: false, BANK_CARD: false,
  ssn: false, passport: false, iban: false, birthday: false, mac: false, serial: false,
  home: false, userhost: false, ip: false, bucket: false,
}

/**
 * The settings with every finder off, or with the given fields replaced.
 * @param overrides - fields to replace.
 * @returns a detached settings value.
 */
export const settingsOf = (overrides: Partial<RedactionSettings> = {}): RedactionSettings => ({
  secrets: false,
  personal: false,
  kinds: { ...KINDS_OFF },
  words: [],
  wordsAnyCase: false,
  wordsWhole: false,
  rules: [],
  allow: [],
  actions: {},
  ...overrides,
})

/**
 * What `describe()` answers for one settings value.
 * @param overrides - settings fields to replace.
 * @returns the description.
 */
export const describeOf = (overrides: Partial<RedactionSettings> = {}): RedactionDescribe => ({
  settings: settingsOf(overrides),
  revision: 4,
  enabled: overrides.secrets === true,
  fingerprint: 'abcdef0123456789',
  placeholderKeyReady: true,
  summary: [{
    day: '2026-12-12',
    requests: 3,
    replaced: 5,
    warned: 1,
    blocked: 2,
    byKind: { EMAIL: 3, API_KEY: 2 },
    byHour: new Array<number>(24).fill(0),
  }],
})

/**
 * What `update()` answers after it stored the settings it is given.
 * @param settings - settings in force after the edit.
 * @returns the update result.
 */
export const updateOf = (settings: RedactionSettings): RedactionUpdateResult => ({
  settings,
  revision: 5,
  fingerprint: 'ffff0000dddd1111',
  enabled: settings.secrets,
})

/** What `preview()` answers for a text with one email address. */
export const PREVIEW: RedactionPreview = {
  text: 'Write to {{EMAIL_1a2b3c4d}}.',
  replaced: 1,
  hits: [
    { kind: 'EMAIL', by: 'rule', placeholder: '{{EMAIL_1a2b3c4d}}', action: 'redact', head: 'a**', len: 15 },
    { kind: 'WORD', by: 'word', placeholder: '{{WORD_5e6f7a8b}}', action: 'warn', head: 'c**', len: 5 },
  ],
}

/**
 * One request record of the summary listing.
 * @param id - record identifier.
 * @param overrides - fields to replace.
 * @returns the summary.
 */
export const summaryOf = (id: string, overrides: Partial<RedactionRequestSummary> = {}): RedactionRequestSummary => ({
  id,
  time: '2026-12-12T10:00:00.000Z',
  turn: 1,
  step: 2,
  provider: 'deepseek',
  model: 'deepseek-chat',
  fingerprint: 'abcdef0123456789',
  values: 2,
  replaced: 3,
  warned: 0,
  blocked: 0,
  tookMs: 12,
  ...overrides,
})

/**
 * One request record with its hit details.
 * @param id - record identifier.
 * @param overrides - fields the test changes.
 * @returns the record.
 */
export const recordOf = (id: string, overrides: Partial<RedactionRequestRecord> = {}): RedactionRequestRecord => ({
  ...summaryOf(id),
  v: 1,
  hits: [
    { kind: 'API_KEY', by: 'rule', placeholder: '{{API_KEY_9f8e7d6c}}', action: 'block', head: 's**', len: 51, path: 'messages[1].content[0].text', count: 2 },
    { kind: 'EMAIL', by: 'rule', placeholder: '{{EMAIL_1a2b3c4d}}', action: 'redact', head: 'a**', len: 15, path: 'tools[0].description', count: 1 },
  ],
  ...overrides,
})
