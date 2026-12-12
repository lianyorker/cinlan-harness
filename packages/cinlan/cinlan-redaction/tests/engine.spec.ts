/**
 * Rule library, actions, keywords, custom rules, the allow list, the candidate
 * prefilter, the result cache, the rule fingerprint, and placeholder restoration.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { anchorLiterals, RedactionPrefilter } from '../src/prefilter.ts'
import { CATEGORY_IDS, RULES } from '../src/rules.ts'
import { compileOptions, RedactionEngine, RedactionRuleError, rulesFingerprint, StreamRestorer } from '../src/engine.ts'
import { DEFAULT_PERSONAL_KINDS } from '../src/settings.ts'
import { PlaceholderStore } from '../src/store.ts'
import type { RedactionPersonalKinds, RedactionSettings } from '../src/types.ts'

/** All personal-data kinds on, so one settings value covers every rule. */
const ALL_KINDS: RedactionPersonalKinds = { ...DEFAULT_PERSONAL_KINDS, ...Object.fromEntries(CATEGORY_IDS.map(id => [id, true])) }

/** One settings value with every finder active. */
const all: RedactionSettings = {
  secrets: true, personal: true, kinds: ALL_KINDS, words: [], wordsAnyCase: false, wordsWhole: false, rules: [], allow: [], actions: {},
}

/** Engine over every rule; `cacheEntries` is small so eviction is reachable. */
function engine(settings: Partial<RedactionSettings> = {}): RedactionEngine {
  const full = { ...all, ...settings }
  return new RedactionEngine(compileOptions(full), new PlaceholderStore(undefined, 1_000), 64, rulesFingerprint(full))
}

/** Kinds of every value the engine finds in the text. */
function kinds(text: string, settings: Partial<RedactionSettings> = {}): string[] {
  return [...new Set(engine(settings).mask(text).hits.map(hit => hit.kind))]
}

/** The placeholder text the engine writes for the whole text. */
function masked(text: string, settings: Partial<RedactionSettings> = {}): string {
  return engine(settings).mask(text).text
}

/** A mnemonic of word-list words: `count` - 1 times `abandon`, then `last`. */
const mnemonic = (count: number, last: string): string => [...Array<string>(count - 1)].fill('abandon').concat(last).join(' ')

describe('built-in rules', () => {
  it('masks a mnemonic as one value at each of its lengths, and leaves shorter or mixed runs alone', () => {
    for (const count of [12, 15, 18, 21, 24]) {
      const phrase = mnemonic(count, 'about')
      expect(kinds('recovery phrase: ' + phrase)).toEqual(['SEED_PHRASE'])
      const outcome = engine().mask('recovery phrase: ' + phrase)
      expect(outcome.replaced).toBe(1)
      expect(outcome.text).toBe('recovery phrase: ' + String(outcome.hits[0]?.placeholder))
    }
    expect(kinds(mnemonic(11, 'about'))).toEqual([])
    expect(kinds(mnemonic(11, 'abandon') + ' qqqqwwww')).toEqual([])
    expect(kinds('the quick brown fox jumps over the lazy dog again and again today more')).toEqual([])
    // A phrase inside a Chinese sentence is found on its own.
    expect(kinds('备份：' + mnemonic(12, 'about') + '，请妥善保存')).toEqual(['SEED_PHRASE'])
    // A longer run of word-list words than any mnemonic length is masked up to the longest mnemonic.
    expect(kinds(mnemonic(30, 'about'))).toEqual(['SEED_PHRASE'])
  })

  it.each([
    ['SEED_PHRASE', 'mnemonic: ' + mnemonic(12, 'about'), 'a dozen common words about abandon and ability'],
    ['PRIVATE_KEY', '-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA0Z3VS5JJcds3xfn/ygWyF8PbnGy0AHd\n-----END RSA PRIVATE KEY-----', 'use ssh-keygen to make a new key pair'],
    ['API_KEY', 'api key: sk-abcdefghijklmnopqrstuvwxyz0123456789', 'the task list has 20 items today'],
    ['API_KEY', 'token: github_pat_11ABCDEFG0abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGH', 'visit github.com to read the docs'],
    ['TOKEN', 'session token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEyMzQ1In0.c2lnbmF0dXJlLXZhbHVlLTEyMw', 'a.b.c is not a token'],
    ['SECRET', 'password: Hunter2Secret!', 'the password field is required'],
    ['PASSWORD', 'see https://deploy:Sup3rSecret@repo.corp.example.cn/pkg', 'see https://repo.corp.example.cn/pkg'],
    ['EMAIL', 'write to alice.wu@corp.cn today', 'write to git@github.com instead'],
    ['PHONE', 'call 13812345678 now', 'call 12345678901 now'],
    ['ID_CARD', 'id 11010519491231002X', 'id 110105194912310021'],
    ['BANK_CARD', 'card 4111 1111 1111 1111', 'card 4111 1111 1111 1112'],
    ['SSN', 'ssn 456-12-3456', 'ssn 000-12-3456'],
    ['PASSPORT', 'passport EG1234567', 'passport AAA'],
    ['IBAN', 'iban DE89370400440532013000', 'iban DE89370400440532013001'],
    ['BIRTHDAY', 'date of birth 1990-05-17', 'the meeting is on 2026-12-12'],
    ['MAC', 'mac 00:1A:2B:3C:4D:5E', 'mac 00:11:22:33:44:55'],
    ['SERIAL', 'serial number: XB7421', 'serial number is unknown'],
    ['USERNAME', 'look in /home/nightjar/notes.txt', 'look in /home/user/notes.txt'],
    ['USERNAME', 'ssh deploy@build.internal.corp', 'ssh git@github.com'],
    ['HOSTNAME', '  HostName build.internal.corp', '  HostName localhost'],
    ['IP', 'host 93.184.216.34', 'host 192.168.1.20'],
    ['BUCKET', 'logs in s3://acme-prod-logs', 'logs in s3://my-bucket'],
  ] as const)('finds a %s value and leaves its negative alone', (kind, positive, negative) => {
    expect(kinds(positive)).toContain(kind)
    expect(kinds(negative)).not.toContain(kind)
  })

  it('refuses a bank card, an identity card, and an IBAN whose check digit is wrong', () => {
    expect(masked('card 4111111111111112 card')).toBe('card 4111111111111112 card')
    expect(kinds('id 110105194912310021')).not.toContain('ID_CARD')
    expect(kinds('id 11010519491231002X')).toContain('ID_CARD')
    expect(kinds('iban DE89370400440532013001')).not.toContain('IBAN')
    expect(kinds('iban DE89370400440532013000')).toContain('IBAN')
    expect(masked('card 4111111111111111')).not.toContain('4111111111111111')
  })

  it('keeps the domain, host, user, address, and bucket kinds off unless a kind is switched on', () => {
    const text = 'ssh deploy@build.internal.corp and host 93.184.216.34 and s3://acme-prod-logs'
    const defaults = { ...all, personal: false, kinds: DEFAULT_PERSONAL_KINDS }
    expect(kinds(text, defaults)).toEqual([])
    expect(RULES.filter(rule => rule.cat !== undefined && rule.cat !== 'personal').every(rule => CATEGORY_IDS.includes(rule.cat as never))).toBe(true)
  })

  it('honours the two master switches and the per-kind switches', () => {
    const text = 'sk-abcdefghijklmnopqrstuvwxyz0123456789 alice.wu@corp.cn 13812345678'
    expect(kinds(text, { secrets: false, personal: false })).toEqual([])
    expect(kinds(text, { personal: false })).toEqual(['API_KEY'])
    expect(kinds(text, { secrets: false })).toEqual(['EMAIL', 'PHONE'])
    expect(kinds(text, { secrets: false, kinds: { ...ALL_KINDS, PHONE: false } })).toEqual(['EMAIL'])
  })

  it('reports a masked head and the value length, never the value', () => {
    const [hit] = engine().mask('mail alice.wu@corp.cn').hits
    if (hit === undefined) throw new Error('no hit')
    expect(hit).toMatchObject({ kind: 'EMAIL', by: 'rule', action: 'redact', head: 'a**', len: 16 })
    expect(hit.placeholder).toMatch(/^\{\{EMAIL_[a-z2-7]{8}\}\}$/u)
  })
})

describe('keywords, custom rules, and the allow list', () => {
  const base = { secrets: false, personal: false, kinds: DEFAULT_PERSONAL_KINDS }

  it('matches keywords literally, case-insensitively, and as whole words', () => {
    expect(kinds('Project Nightjar and NIGHTJAR', { ...base, words: ['nightjar'] })).toEqual([])
    expect(kinds('Project Nightjar and NIGHTJAR', { ...base, words: ['Nightjar'] })).toEqual(['WORD'])
    expect(masked('Project Nightjar and NIGHTJAR', { ...base, words: ['nightjar'], wordsAnyCase: true })).toMatch(/^Project \{\{WORD_[a-z2-7]{8}\}\} and \{\{WORD_[a-z2-7]{8}\}\}$/u)
    expect(kinds('XABC and YABCZ', { ...base, words: ['ABC'], wordsWhole: true })).toEqual([])
    expect(kinds('XABC then ABC', { ...base, words: ['ABC'], wordsWhole: true })).toEqual(['WORD'])
    expect(kinds('XABC then ABC', { ...base, words: ['ABC'] })).toEqual(['WORD'])
  })

  it('compiles prefix and regular-expression rules under their own kind', () => {
    const rules = [{ kind: 'TICKET', prefix: 'TICKET-' }, { kind: 'CVE', regex: 'CVE-\\d{4}-\\d{4,7}' }]
    const text = 'see TICKET-12345678 and CVE-2026-12345'
    expect(kinds(text, { ...base, rules })).toEqual(['TICKET', 'CVE'])
    expect(engine({ ...base, rules }).mask(text).hits.map(hit => hit.by)).toEqual(['custom', 'custom'])
    expect(kinds('TICKET-123', { ...base, rules })).toEqual([])
  })

  it('refuses a custom rule or an allow pattern that is not usable', () => {
    expect(() => engine({ ...base, rules: [{ kind: 'BAD(', regex: 'x' }] })).toThrow(RedactionRuleError)
    expect(() => engine({ ...base, rules: [{ kind: 'EMPTY' }] })).toThrow(RedactionRuleError)
    expect(() => engine({ ...base, rules: [{ kind: 'X', regex: '(' }] })).toThrow(/does not compile/u)
    expect(() => engine({ ...base, allow: ['/([/'] })).toThrow(RedactionRuleError)
  })

  it('passes allow-listed values and patterns unchanged', () => {
    const text = 'alice.wu@corp.cn and bob.stone@corp.cn'
    expect(kinds(text, { ...base, personal: true, allow: ['alice.wu@corp.cn'] })).toEqual(['EMAIL'])
    expect(kinds(text, { ...base, personal: true, allow: ['ALICE.WU@CORP.CN'] })).toEqual(['EMAIL'])
    expect(kinds(text, { ...base, personal: true, allow: ['/^alice\\./'] })).toEqual(['EMAIL'])
    expect(kinds(text, { ...base, personal: true, allow: ['/alice\\.wu@corp\\.cn/'] })).toEqual(['EMAIL'])
    expect(kinds('TICKET-12345678', { ...base, rules: [{ kind: 'TICKET', prefix: 'TICKET-' }], allow: ['TICKET-12345678'] })).toEqual([])
  })
})

describe('actions', () => {
  const text = 'mail alice.wu@corp.cn about ticket-42'
  const settings = { secrets: false, kinds: DEFAULT_PERSONAL_KINDS, words: ['ticket-42'] }

  it('redacts by default, sends a warned value as written, and reports a blocked value', () => {
    expect(masked(text, settings)).toMatch(/^mail \{\{EMAIL_[a-z2-7]{8}\}\} about \{\{WORD_[a-z2-7]{8}\}\}$/u)
    const warned = engine({ ...settings, actions: { EMAIL: 'warn' } }).mask(text)
    expect(warned.text).toMatch(/^mail alice\.wu@corp\.cn about \{\{WORD_[a-z2-7]{8}\}\}$/u)
    expect(warned.replaced).toBe(1)
    expect(warned.hits.find(hit => hit.kind === 'EMAIL')).toMatchObject({ action: 'warn', count: 1 })
    const blocked = engine({ ...settings, actions: { WORD: 'block' } }).mask(text)
    expect(blocked.hits.find(hit => hit.kind === 'WORD')).toMatchObject({ action: 'block', count: 1 })
    expect(masked('a b', { ...settings, actions: { NOPE: 'block' } })).toBe('a b')
  })

  it('keeps a warned value out of the restore table', () => {
    const store = new PlaceholderStore(undefined, 16)
    const options = compileOptions({ ...all, actions: { EMAIL: 'warn' } })
    const hit = new RedactionEngine(options, store, 16, 'f').mask('alice.wu@corp.cn').hits[0]
    if (hit === undefined) throw new Error('no hit')
    expect(store.value(hit.placeholder)).toBeUndefined()
  })
})

describe('candidate prefilter', () => {
  const samples = [
    'The quick brown fox jumps over the lazy dog. ' + 'a'.repeat(2_000),
    'Run pnpm install && pnpm run build in D:\\Company\\cinlan then report the result.',
    'version 1.2.3 built at 2026-11-02 by release 8.8.8.8? no: 10.0.0.1 and 10.0.0.2',
    'ssh deploy@build.internal.corp; host 93.184.216.34; s3://acme-prod-logs',
    'ssn 456-12-3456 passport EG1234567',
    'sk-abcdefghijklmnopqrstuvwxyz0123456789 alice.wu@corp.cn 13812345678 11010519491231002X',
    'card 4111 1111 1111 1111 iban DE89370400440532013000 ssn 123-45-6789 passport no. EG1234567',
    'mac 00:1A:2B:3C:4D:5E serial number: XB7421 date of birth 1990-05-17 /home/nightjar',
    'password: Hunter2Secret! MY_SERVICE_KEY=abcdefghijklmnop1234 cookie: session=abcdefgh1234',
    '-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA0Z3VS5JJcds3xfn/ygWyF8PbnGy0AHd\n-----END RSA PRIVATE KEY-----',
    'https://deploy:Sup3rSecret@repo.corp.example.cn/pkg?next=/home/nightjar',
    'nightjar NIGHTJAR Nightjar xnightjar',
    'TICKET-12345678 CVE-2026-12345 nothing else',
    'a@b a1 a-b 1.2 12:30 [x] (y) {z} {{not_a_placeholder}}',
    '电话：13812345678，邮箱 nobody@nowhere.invalid',
    '',
  ]
  const settings: RedactionSettings = {
    ...all, words: ['nightjar'], wordsAnyCase: true, rules: [{ kind: 'TICKET', prefix: 'TICKET-' }, { kind: 'CVE', regex: 'CVE-\\d{4}-\\d{4,7}' }],
    allow: ['a@b'],
  }

  it('finds exactly what the full rule set finds on every sample', () => {
    const store = new PlaceholderStore(undefined, 1_000)
    const fingerprint = rulesFingerprint(settings)
    const quick = new RedactionEngine(compileOptions(settings), store, 64, fingerprint)
    const full = new RedactionEngine(compileOptions(settings), store, 64, fingerprint, RedactionPrefilter.build([null]))
    for (const text of samples) {
      expect(quick.mask(text)).toEqual(full.mask(text))
    }
  })

  it('skips a clean text without running the rules and scans a text with a candidate', () => {
    const store = new PlaceholderStore(undefined, 16)
    const engine = new RedactionEngine(compileOptions(all), store, 16, 'f')
    expect(engine.mask('nothing to see here, only words').hits).toEqual([])
    expect(store.size).toBe(0)
    expect(engine.mask('mail a@b.co').hits).toHaveLength(1)
    expect(store.size).toBe(1)
  })

  it('derives required literals from rule sources and reports rules without one', () => {
    expect(anchorLiterals(/sk-[A-Za-z0-9_-]{20,}/u)).toEqual(['sk-'])
    expect(anchorLiterals(/\d{7}/u)).toBeNull()
    expect(anchorLiterals(/\d{3}-\d{2}-\d{4}/u)).toEqual(['-'])
    expect(anchorLiterals(/foo|(?:bar|baz)\.qux/i)).toEqual(['foo', 'bar', 'baz', '.qux'])
    expect(RULES.filter(rule => rule.anchor !== undefined).map(rule => rule.id)).toEqual(['seed-phrase', 'phone', 'bank-card', 'iban'])
    // A mnemonic pattern has no required literal of its own, so its anchor is what keeps the prefilter effective.
    const seed = RULES.find(rule => rule.id === 'seed-phrase')
    if (seed === undefined) throw new Error('the seed-phrase rule is missing')
    expect(anchorLiterals(seed.re)).toBeNull()
  })
})

describe('result cache and rule fingerprint', () => {
  it('reuses the result of an equal text and keeps results apart by rule set', () => {
    const store = new PlaceholderStore(undefined, 1_000)
    const options = compileOptions(all)
    const engine = new RedactionEngine(options, store, 2, 'f')
    const first = engine.mask('alice.wu@corp.cn')
    expect(engine.mask('alice.wu@corp.cn')).toBe(first)
    engine.mask('13812345678')
    engine.mask('11010519491231002X')
    engine.mask('a third text evicts the oldest result')
    expect(engine.mask('alice.wu@corp.cn')).not.toBe(first)
    const other = new RedactionEngine(compileOptions({ ...all, personal: false }), store, 64, 'g')
    expect(other.mask('alice.wu@corp.cn').hits).toEqual([])
  })

  it('computes one fingerprint for equal settings and another for any setting that changes a result', () => {
    expect(rulesFingerprint(all)).toBe(rulesFingerprint({ ...all }))
    expect(rulesFingerprint(all)).toMatch(/^[0-9a-f]{16}$/u)
    for (const change of [{ secrets: false }, { personal: false }, { kinds: { ...ALL_KINDS, EMAIL: false } }, { words: ['x'] }, { wordsAnyCase: true }, { wordsWhole: true }, { rules: [{ kind: 'X', prefix: 'x-' }] }, { allow: ['y'] }, { actions: { EMAIL: 'warn' } }] as const) {
      expect(rulesFingerprint({ ...all, ...change })).not.toBe(rulesFingerprint(all))
    }
    expect(rulesFingerprint({ ...all, kinds: { ...ALL_KINDS, PHONE: true, EMAIL: true } })).toBe(rulesFingerprint(all))
  })
})

describe('placeholder restoration', () => {
  it('gives one value one placeholder across engines over one key and restores it in output', () => {
    const directory = mkdtempSync(join(tmpdir(), 'clh-redaction-key-'))
    try {
      const first = new PlaceholderStore(join(directory, 'placeholder-key'), 16)
      const maskedText = new RedactionEngine(compileOptions(all), first, 16, 'f').mask('alice.wu@corp.cn').text
      const again = new PlaceholderStore(join(directory, 'placeholder-key'), 16)
      expect(new RedactionEngine(compileOptions(all), again, 16, 'f').mask('alice.wu@corp.cn').text).toBe(maskedText)
      const restorer = new StreamRestorer(first)
      expect(restorer.push(maskedText) + restorer.flush()).toBe('alice.wu@corp.cn')
      expect(first.persistent).toBe(true)
    } finally { rmSync(directory, { recursive: true, force: true }) }
  })

  it('restores a placeholder split across chunks, in any kind letter case, and without braces', () => {
    const store = new PlaceholderStore(undefined, 16)
    const placeholder = new RedactionEngine(compileOptions(all), store, 16, 'f').mask('alice.wu@corp.cn').text
    const body = placeholder.slice(2, -2)
    const restorer = new StreamRestorer(store)
    let out = restorer.push(placeholder.slice(0, 7))
    out += restorer.push(placeholder.slice(7, 15))
    out += restorer.push(placeholder.slice(15) + '!')
    out += restorer.flush()
    expect(out).toBe('alice.wu@corp.cn!')
    const other = new StreamRestorer(store)
    expect(other.push(body.toUpperCase()) + other.flush()).toBe('alice.wu@corp.cn')
    const bare = new StreamRestorer(store)
    expect(bare.push(body) + bare.flush()).toBe('alice.wu@corp.cn')
  })

  it('keeps an unknown or evicted placeholder as written', () => {
    const store = new PlaceholderStore(undefined, 16)
    const options = compileOptions(all)
    const placeholder = new RedactionEngine(options, store, 16, 'f').mask('alice.wu@corp.cn').text
    store.forget(placeholder)
    const restorer = new StreamRestorer(store)
    expect(restorer.push(placeholder) + restorer.flush()).toBe(placeholder)
    const small = new PlaceholderStore(undefined, 16)
    const tiny = new RedactionEngine(options, small, 16, 'f')
    const kept = tiny.mask('alice.wu@corp.cn').text
    for (let i = 0; i < 20; i++) tiny.mask('138' + String(i).padStart(8, '0'))
    expect(small.value(kept)).toBeUndefined()
  })

  it('refuses a chunk after the stream was flushed', () => {
    const restorer = new StreamRestorer(new PlaceholderStore(undefined, 16))
    restorer.flush()
    expect(() => restorer.push('x')).toThrow(/flushed/u)
  })
})
