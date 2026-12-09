/**
 * The declared display copy of the six security-research presets: the
 * composition is the single home of that copy, so this spec guards it where it
 * lives. Every preset declares its `name` and `description` in all eight
 * shipped interface languages, each language stays in its own script, and every
 * language names the role in its own words.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const PATCH = new URL('../../cinlan-security-bundle/presets/security-research.patch.yml', import.meta.url)
const IDS = ['security-research', 'security-recon', 'security-assess', 'security-vuln', 'security-exploit', 'security-internal']
const LOCALES = ['en', 'zh', 'ja', 'es', 'fr', 'de', 'ru', 'pt']
/** Languages written in Latin or Cyrillic script; none may carry CJK text. */
const NON_CJK = ['en', 'es', 'fr', 'de', 'ru', 'pt']
const CJK = /[\u3040-\u30ff\u4e00-\u9fff]/
const LATIN = /[A-Za-z]/

/** One declared field's translations, read from the preset block the id opens. */
function declared(id: string, field: 'name' | 'description'): Record<string, string> {
  const text = readFileSync(PATCH, 'utf8')
  const block = new RegExp(`^        id: ${id}\\n        name:\\n(?<name>(?:          .+\\n)+)        description:\\n(?<description>(?:          .+\\n)+)`, 'm').exec(text)
  const lines = block?.groups?.[field]
  if (lines === undefined) throw new Error(`no declared copy for ${id}`)
  const entries = lines.split('\n').filter(line => line.trim() !== '')
    .map((line) => {
      const match = /^          (?<locale>[a-z]+): (?<value>.*)$/.exec(line)
      const groups = match?.groups
      if (groups?.locale === undefined || groups.value === undefined) throw new Error(`unreadable declaration line: ${line}`)
      return [groups.locale, JSON.parse(groups.value) as string] as const
    })
  return Object.fromEntries(entries)
}

describe('the declared preset copy', () => {
  it.each(IDS)('carries every shipped language for %s', (id) => {
    for (const field of ['name', 'description'] as const) {
      const copy = declared(id, field)
      expect(Object.keys(copy).sort(), `${id}/${field}`).toEqual([...LOCALES].sort())
      for (const locale of LOCALES) expect(copy[locale]?.trim(), `${id}/${field}/${locale}`).not.toBe('')
    }
  })

  it.each(IDS)('keeps each language of %s in its own script', (id) => {
    for (const field of ['name', 'description'] as const) {
      const copy = declared(id, field)
      for (const locale of LOCALES) {
        const text = copy[locale] ?? ''
        if (NON_CJK.includes(locale)) expect(CJK.test(text), `${id}/${field}/${locale}`).toBe(false)
        else expect(LATIN.test(text), `${id}/${field}/${locale}`).toBe(false)
      }
    }
  })

  it.each(IDS)('names the %s role in its own words in every language', (id) => {
    const names = LOCALES.map(locale => declared(id, 'name')[locale])
    expect(new Set(names).size, id).toBe(LOCALES.length)
  })
})
