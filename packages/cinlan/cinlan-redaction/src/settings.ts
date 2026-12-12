/**
 * Loader configuration of the redaction service and the settings value it
 * resolves to. The rule fields are volatile: the Settings page writes them into
 * the plugin's profile entry and every request reads the value in force then.
 *
 * @module @cinlan/clh-cinlan-redaction/src/settings
 */

import type { Volatile } from '@cinlan/cordis'
import z from '@cinlan/schemastery'
import type { RedactionAction, RedactionCustomRule, RedactionPersonalKinds, RedactionSettings } from './types.ts'

/** Loader configuration of the redaction service. */
export interface Config {
  /** Master switch for secrets. */
  readonly secrets: Volatile<boolean>
  /** Master switch for personal data. */
  readonly personal: Volatile<boolean>
  /** Per-kind switches below the personal-data master switch. */
  readonly kinds: Volatile<RedactionPersonalKinds>
  /** Keywords the user named. */
  readonly words: Volatile<string[]>
  /** Match keywords regardless of letter case. */
  readonly wordsAnyCase: Volatile<boolean>
  /** Match keywords only as whole words. */
  readonly wordsWhole: Volatile<boolean>
  /** User-defined prefix and regular-expression rules. */
  readonly rules: Volatile<RedactionCustomRule[]>
  /** Values that always pass unchanged. */
  readonly allow: Volatile<string[]>
  /** Per-kind action; a kind absent here redacts. */
  readonly actions: Volatile<Record<string, RedactionAction>>
  /** Most texts whose mask result is kept in memory; the least recently used leaves first. */
  readonly cacheEntries: number
  /** Most values the restore table remembers before it drops the least recently used half. */
  readonly restoreCapacity: number
  /** Days a daily summary file is kept. */
  readonly retentionDays: number
  /** Most Unicode code points of excerpts one request records. */
  readonly excerptTotalChars: number
}

/** Days the summary of the Settings page covers; a shorter retention cannot serve it. */
export const SUMMARY_DAYS = 7

/** Per-kind switches a settings form inherits: the four core kinds on, every other kind off. */
export const DEFAULT_PERSONAL_KINDS: RedactionPersonalKinds = Object.freeze({
  EMAIL: true, PHONE: true, ID_CARD: true, BANK_CARD: true,
  ssn: false, passport: false, iban: false, birthday: false, mac: false, serial: false,
  home: false, userhost: false, ip: false, bucket: false,
})

const kind = (fallback: boolean) => z.boolean().default(fallback)

/** Loader input of {@link Config}: every field optional, a volatile field given as its plain value. */
export type ConfigInput = { [K in keyof Config]?: Config[K] extends Volatile<infer T> ? T : Config[K] }

/** Loader schema of {@link Config}. */
export const CONFIG_SCHEMA = z.object({
  secrets: z.boolean().default(false).volatile(),
  personal: z.boolean().default(false).volatile(),
  kinds: z.object({
    EMAIL: kind(true), PHONE: kind(true), ID_CARD: kind(true), BANK_CARD: kind(true),
    ssn: kind(false), passport: kind(false), iban: kind(false), birthday: kind(false), mac: kind(false),
    serial: kind(false), home: kind(false), userhost: kind(false), ip: kind(false), bucket: kind(false),
  }).default({ ...DEFAULT_PERSONAL_KINDS }).volatile(),
  words: z.array(z.string()).default([]).volatile(),
  wordsAnyCase: z.boolean().default(false).volatile(),
  wordsWhole: z.boolean().default(false).volatile(),
  rules: z.array(z.object({
    kind: z.string().required(),
    prefix: z.string(),
    regex: z.string(),
  })).default([]).volatile(),
  allow: z.array(z.string()).default([]).volatile(),
  actions: z.dict(z.union(['redact', 'warn', 'block'] as const)).default({}).volatile(),
  cacheEntries: z.natural().min(16).default(2048),
  restoreCapacity: z.natural().min(16).default(200_000),
  retentionDays: z.natural().min(SUMMARY_DAYS).default(14),
  excerptTotalChars: z.natural().default(4000),
}) as z<ConfigInput, Config>

/** Names of the settings fields the Settings page edits. */
export const SETTING_FIELDS: ReadonlySet<string> = new Set([
  'secrets', 'personal', 'kinds', 'words', 'wordsAnyCase', 'wordsWhole', 'rules', 'allow', 'actions',
])

/** Names of the personal-data kinds. */
export const PERSONAL_KIND_NAMES: readonly string[] = Object.keys(DEFAULT_PERSONAL_KINDS)

/**
 * Read the settings in force for the next request.
 * @param config - live configuration of the service.
 * @returns a detached settings value.
 */
export function readSettings(config: Config): RedactionSettings {
  return {
    secrets: config.secrets.get(),
    personal: config.personal.get(),
    kinds: { ...config.kinds.get() },
    words: [...config.words.get()],
    wordsAnyCase: config.wordsAnyCase.get(),
    wordsWhole: config.wordsWhole.get(),
    rules: config.rules.get().map(rule => ({ ...rule })),
    allow: [...config.allow.get()],
    actions: { ...config.actions.get() },
  }
}
