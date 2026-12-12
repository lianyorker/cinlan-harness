/**
 * The two text views of a record's excerpts: the rewritten text with its
 * placeholders marked, and the same text with each placeholder shown as the
 * shape of the value it stands for. Both are built from the rewritten text the
 * record carries; a value never enters either.
 *
 * @module @cinlan/clh-client-ui-redaction/src/client/ExcerptViews
 */

import type { ReactNode } from 'react'
import type { RedactionRequestHit } from '@cinlan/clh-cinlan-redaction/types'
import css from './Redaction.module.css'

/** A placeholder as the engine writes it: a kind name and eight lowercase letters or digits in double braces. */
const PLACEHOLDER = /\{\{[A-Z][A-Z0-9_]*_[a-z0-9]{8}\}\}/gu

/** One run of an excerpt: plain rewritten text, or one placeholder. */
interface Part {
  readonly text: string
  /** Whether the run is one placeholder. */
  readonly placeholder: boolean
}

/**
 * Split one excerpt into its plain runs and its placeholders.
 * @param text - rewritten text of an excerpt or of a hit's context.
 * @returns the runs in text order; one run for a text without a placeholder.
 */
export function splitExcerpt(text: string): Part[] {
  const parts: Part[] = []
  let last = 0
  for (const match of text.matchAll(PLACEHOLDER)) {
    const at = match.index
    if (at > last) parts.push({ text: text.slice(last, at), placeholder: false })
    parts.push({ text: match[0], placeholder: true })
    last = at + match[0].length
  }
  if (last < text.length) parts.push({ text: text.slice(last), placeholder: false })
  return parts
}

/**
 * What a placeholder shows in the value-shape view: the masked head and the length of the value.
 * @param placeholder - the placeholder as it stands in the rewritten text.
 * @param hits - the hits of the record, which carry the masked head and the length.
 * @returns the shape, or the placeholder itself when the record holds no hit for it.
 */
export function shapeOf(placeholder: string, hits: readonly RedactionRequestHit[]): string {
  const hit = hits.find(candidate => candidate.placeholder === placeholder)
  return hit === undefined ? placeholder : `${hit.head}…(${hit.len})`
}

/** The pieces of one excerpt under one choice of what a placeholder shows as. */
function pieces(text: string, shaped: (placeholder: string) => ReactNode): ReactNode[] {
  return splitExcerpt(text).map((part, index) => {
    if (!part.placeholder) return part.text
    return <span key={index}>{shaped(part.text)}</span>
  })
}

/**
 * Show a rewritten text with each placeholder marked.
 * @param props - the rewritten text.
 * @returns the text; each placeholder is one marked run.
 */
export function MaskedText({ text }: { readonly text: string }): ReactNode {
  return (
    <span className={css.excerptText}>
      {pieces(text, (placeholder) => { return <mark className={css.mark}>{placeholder}</mark> })}
    </span>
  )
}

/**
 * Show a rewritten text with each placeholder in the shape of its value.
 * @param props - the rewritten text and the hits of its record.
 * @returns the text; each placeholder is one run that names the masked head and the length of the value.
 */
export function ShapedText({ text, hits }: { readonly text: string; readonly hits: readonly RedactionRequestHit[] }): ReactNode {
  return (
    <span className={css.excerptText}>
      {pieces(text, (placeholder) => { return <span className={css.shaped}>{shapeOf(placeholder, hits)}</span> })}
    </span>
  )
}
