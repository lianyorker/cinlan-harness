/**
 * Display resolution for roster presets, shared by every surface that renders
 * preset names: shipped presets resolve through locale dictionary keys, a
 * declaration that publishes translations resolves through the caller's locale
 * resolver, and a declaration that publishes one literal string is never
 * translated. A pure fold with no runtime imports, so
 * browser bundles inline it and the Host uses the same single home for which
 * shipped id carries which copy key.
 * @module @cinlan/clh-agent-preset-registry/display
 */

import type { LocalizedText } from '@cinlan/clh-package-manifest'
import type { BuiltInPresetCopyKey, PresetDisplaySource, PresetDisplayText } from './types.ts'

interface PresetLocaleKeys {
  readonly name: BuiltInPresetCopyKey
  readonly description: BuiltInPresetCopyKey
}

const BUILT_IN_PRESET_KEYS: Readonly<Partial<Record<string, PresetLocaleKeys>>> = {
  standard: { name: 'presetStandardName', description: 'presetStandardDescription' },
  ptc: { name: 'presetPtcName', description: 'presetPtcDescription' },
  minimal: { name: 'presetMinimalName', description: 'presetMinimalDescription' },
  cordis: { name: 'presetCordisName', description: 'presetCordisDescription' },
}

/**
 * Whether a roster row belongs to the installation's own presets: a declaration that marks itself
 * `builtIn`, or a shipped preset id whose copy the dictionaries carry. A shipped preset publishes no
 * `name`; a declaration that names itself owns its copy, and a marked id the dictionaries do not
 * carry keeps that declared copy.
 * @param preset - roster row.
 * @returns true for a marked declaration, or a shipped preset id without a published name.
 */
export function isBuiltInPreset(preset: PresetDisplaySource): boolean {
  return preset.builtIn === true || (preset.name === undefined && BUILT_IN_PRESET_KEYS[preset.id] !== undefined)
}

/**
 * One declared field as a reader without a locale resolver sees it.
 * @param text - declared literal or translations.
 * @returns the literal, or the required English entry of a translation map.
 */
function english(text: LocalizedText): string {
  return typeof text === 'string' ? text : text.en
}

/**
 * Resolve preset display copy: dictionary copy for a shipped preset, the
 * caller's locale for a declaration that publishes translations, and the
 * declared literal for one that publishes a single string.
 * @param preset - roster row whose copy is being rendered.
 * @param t - active locale lookup covering {@link BuiltInPresetCopyKey}.
 * @param resolveText - active locale resolution of a declared translation map;
 * omission reads the required English entry.
 * @returns localized copy for a known shipped preset, otherwise declaration metadata.
 */
export function presetDisplayText(
  preset: PresetDisplaySource,
  t: (key: BuiltInPresetCopyKey) => string,
  resolveText?: (text: LocalizedText) => string,
): PresetDisplayText {
  const keys = isBuiltInPreset(preset) ? BUILT_IN_PRESET_KEYS[preset.id] : undefined
  if (keys !== undefined) return { name: t(keys.name), description: t(keys.description) }
  const resolve = resolveText ?? english
  return {
    name: preset.name === undefined ? preset.id : resolve(preset.name),
    ...preset.description === undefined ? {} : { description: resolve(preset.description) },
  }
}
