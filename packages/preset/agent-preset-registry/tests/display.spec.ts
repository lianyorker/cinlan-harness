/**
 * Display resolution: shipped presets resolve through dictionary keys, a
 * declaration that publishes translations resolves through the caller's
 * locale, and a declaration that publishes one literal string is never
 * translated.
 */

import { describe, expect, it } from 'vitest'
import type { LocalizedText } from '@cinlan/clh-package-manifest'
import { isBuiltInPreset, presetDisplayText } from '../src/display.ts'
import type { BuiltInPresetCopyKey } from '../src/types.ts'

const t = (key: BuiltInPresetCopyKey): string => `t:${key}`
const zh = (text: LocalizedText): string => typeof text === 'string' ? text : text.zh ?? text.en

describe('presetDisplayText', () => {
  it('resolves a shipped preset through its dictionary keys', () => {
    expect(presetDisplayText({ id: 'standard' }, t)).toEqual({
      name: 't:presetStandardName',
      description: 't:presetStandardDescription',
    })
  })

  it('keeps user-authored metadata untranslated', () => {
    expect(presetDisplayText({ id: 'mine', name: '我的模式', description: '自述' }, t))
      .toEqual({ name: '我的模式', description: '自述' })
  })

  it('resolves a declared translation map through the caller locale', () => {
    const declared = { id: 'mine', name: { en: 'Mine', zh: '我的模式' }, description: { en: 'About', zh: '自述' } }

    expect(presetDisplayText(declared, t, zh)).toEqual({ name: '我的模式', description: '自述' })
    // Without a resolver the required English entry is what a reader gets.
    expect(presetDisplayText(declared, t)).toEqual({ name: 'Mine', description: 'About' })
    // A declaration that names itself owns its copy, translations included.
    expect(presetDisplayText({ id: 'standard', name: { en: 'Standard', zh: '标准' } }, t, zh)).toEqual({ name: '标准' })
  })

  it('falls back to the id for a preset publishing no metadata', () => {
    // A system id outside the shipped set behaves like authored metadata:
    // there is no dictionary copy to resolve.
    expect(presetDisplayText({ id: 'future' }, t)).toEqual({ name: 'future' })
    expect(presetDisplayText({ id: 'bare' }, t)).toEqual({ name: 'bare' })
  })

  it('keeps the declared copy of a marked preset the dictionaries do not carry', () => {
    const declared = { id: 'security-research', name: { en: 'Security', zh: '安全' }, builtIn: true }

    expect(presetDisplayText(declared, t, zh)).toEqual({ name: '安全' })
  })
})

describe('isBuiltInPreset', () => {
  it('groups a marked declaration with the shipped presets', () => {
    expect(isBuiltInPreset({ id: 'security-research', name: 'Security', builtIn: true })).toBe(true)
    expect(isBuiltInPreset({ id: 'standard' })).toBe(true)
  })

  it('leaves a preset of one\'s own out, a shipped id that names itself included', () => {
    expect(isBuiltInPreset({ id: 'mine', name: 'Mine' })).toBe(false)
    expect(isBuiltInPreset({ id: 'standard', name: 'Standard' })).toBe(false)
  })
})
