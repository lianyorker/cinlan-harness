/**
 * Request rewriting and reply restoration: the two places where redacted
 * text crosses the adapter boundary. Rewriting copies only the request fields
 * it changes; restoration rewrites the model's text, reasoning, and tool-call
 * arguments on their way back.
 *
 * @module @cinlan/clh-cinlan-redaction/src/rewriter
 */

import type { GenerateOptions, RequestMessage, StreamChunk, ToolCallId } from '@cinlan/clh-llm'
import { deepFreeze } from '@cinlan/clh-util-values'
import { HarnessError } from '@cinlan/clh-error'
import type { MaskOutcome, RedactionEngine } from './engine.ts'
import { StreamRestorer } from './engine.ts'
import type { PlaceholderStore } from './store.ts'
import { contextOf, ExcerptBudget, excerptsOf } from './excerpts.ts'
import type { RedactionFieldExcerpt, RedactionRequestHit } from './types.ts'

/** What rewriting one request produced. */
export interface RewrittenRequest {
  /** The request to send; it is the input itself when nothing changed. */
  readonly request: GenerateOptions
  /** Number of replaced occurrences. */
  readonly replaced: number
  /** Number of occurrences sent unchanged under the warn action. */
  readonly warned: number
  /** Whether any occurrence is configured to refuse the request. */
  readonly blocked: boolean
  /** One entry per distinct value and request field. */
  readonly hits: readonly RedactionRequestHit[]
  /** Excerpts of the rewritten fields, cut from the rewritten text. */
  readonly excerpts: readonly RedactionFieldExcerpt[]
}

/** Whether one block carries model-visible text that redaction rewrites. */
function isText(block: { readonly type: string }): boolean {
  return block.type === 'text' || block.type === 'reasoning'
}

/** Accumulate the outcome of one request field. */
class FieldHits {
  private readonly byPlaceholder = new Map<string, RedactionRequestHit>()
  replaced = 0
  warned = 0
  blocked = false
  private readonly excerpts: RedactionFieldExcerpt[] = []

  /**
   * Record what masking one field found, and its excerpts while the budget has room.
   * @param outcome - engine result for the field.
   * @param path - path of the field.
   * @param budget - room left for the excerpts of the request.
   */
  add(outcome: MaskOutcome, path: string, budget: ExcerptBudget): void {
    this.replaced += outcome.replaced
    for (const hit of outcome.hits) {
      if (hit.action === 'warn') this.warned += hit.count
      if (hit.action === 'block') this.blocked = true
      const context = contextOf(outcome, hit.placeholder)
      this.byPlaceholder.set(`${path}\0${hit.placeholder}`, {
        kind: hit.kind, by: hit.by, placeholder: hit.placeholder, action: hit.action, head: hit.head, len: hit.len, path, count: hit.count,
        ...context === undefined ? {} : { context },
      })
    }
    if (outcome.replaced === 0) return
    for (const text of excerptsOf(outcome, budget)) this.excerpts.push({ path, text })
  }

  /** The excerpts of the rewritten fields. */
  fieldExcerpts(): RedactionFieldExcerpt[] {
    return [...this.excerpts]
  }

  /** The recorded hits. */
  entries(): RedactionRequestHit[] {
    return [...this.byPlaceholder.values()]
  }
}

/**
 * Rewrite the system prompt, the text of the conversation messages, the tool
 * definitions, and the tool history of one request. Tool results, tool names,
 * parameter schemas, and attachment references stay as written.
 * @param request - the request the caller assembled; it is read, never mutated.
 * @param engine - engine of the rule set in force.
 * @param excerptTotalChars - most Unicode code points of excerpts the request records.
 * @returns the request to send and what changed; a frozen input yields a frozen result.
 */
export function rewriteRequest(request: GenerateOptions, engine: RedactionEngine, excerptTotalChars: number): RewrittenRequest {
  const hits = new FieldHits()
  const budget = new ExcerptBudget(excerptTotalChars)
  const field = (text: string, path: string): string => {
    const outcome = engine.mask(text)
    hits.add(outcome, path, budget)
    return outcome.text
  }
  const blocks = (content: readonly unknown[], path: string): readonly unknown[] => {
    const out = content.map((block: unknown, index: number) => {
      const typed = block as { readonly type: string; readonly text?: string; readonly arguments?: string }
      if (typed.type === 'tool-call' && typeof typed.arguments === 'string') {
        const argumentsMasked = field(typed.arguments, `${path}[${index}].arguments`)
        if (argumentsMasked === typed.arguments) return block
        return { ...typed, arguments: argumentsMasked }
      }
      if (isText(typed) && typeof typed.text === 'string') {
        const text = field(typed.text, `${path}[${index}].text`)
        if (text === typed.text) return block
        return { ...typed, text }
      }
      return block
    })
    return out.some((block, index) => block !== content[index]) ? out : content
  }
  const messages = request.messages.map((message: RequestMessage, index: number): RequestMessage => {
    if (message.role === 'tool') return message
    const content = blocks(message.content, `messages[${index}].content`) as RequestMessage['content']
    return content === message.content ? message : { ...message, content }
  })
  const tools = request.tools?.map((tool, index: number) => {
    const description = field(tool.description, `tools[${index}].description`)
    return description === tool.description ? tool : { ...tool, description }
  })
  const history = request.toolHistory
  const historyTools = history?.tools.map((tool, index: number) => {
    const description = field(tool.description, `toolHistory.tools[${index}].description`)
    return description === tool.description ? tool : { ...tool, description }
  })
  const updates = history?.updates.map((update, index: number) => {
    const additions = update.additions.map((addition, additionIndex: number) => {
      const description = field(addition.description, `toolHistory.updates[${index}].additions[${additionIndex}].description`)
      return description === addition.description ? addition : { ...addition, description }
    })
    return additions === update.additions ? update : { ...update, additions }
  })
  const system = request.system === undefined ? undefined : field(request.system, 'system')
  if (system === request.system && messages === request.messages && tools === request.tools
    && historyTools === history?.tools && updates === history?.updates) {
    return {
      request, replaced: hits.replaced, warned: hits.warned, blocked: hits.blocked, hits: hits.entries(), excerpts: hits.fieldExcerpts(),
    }
  }
  const clone: GenerateOptions = {
    ...request,
    messages,
    ...system === undefined ? {} : { system },
    ...tools === undefined ? {} : { tools },
    ...history === undefined ? {} : {
      toolHistory: {
        ...history,
        ...(historyTools === undefined ? {} : { tools: historyTools }),
        ...(updates === undefined ? {} : { updates }),
      },
    },
  }
  return {
    request: deepFreeze(clone), replaced: hits.replaced, warned: hits.warned, blocked: hits.blocked,
    hits: hits.entries(), excerpts: hits.fieldExcerpts(),
  }
}

/**
 * Restore placeholders in a model reply while it streams.
 * @param stream - chunks of the adapter.
 * @param store - placeholder table holding the values.
 * @returns chunks whose text, reasoning, and tool-call arguments carry values instead of known placeholders.
 */
export async function* restoreStream(stream: AsyncIterable<StreamChunk>, store: PlaceholderStore): AsyncIterable<StreamChunk> {
  const text = new Map<string, StreamRestorer>()
  const args = new Map<string, { restorer: StreamRestorer; index: number; id: ToolCallId }>()
  const tails = (): StreamChunk[] => {
    const out: StreamChunk[] = []
    for (const [key, restorer] of text) {
      const tail = restorer.flush()
      if (tail !== '') out.push(key.startsWith('r') ? { type: 'reasoning-delta', index: Number(key.slice(1)), text: tail } : { type: 'text-delta', index: Number(key.slice(1)), text: tail })
    }
    for (const entry of args.values()) {
      const tail = entry.restorer.flush()
      if (tail !== '') out.push({ type: 'tool-call-delta', index: entry.index, id: entry.id, argumentsDelta: tail })
    }
    return out
  }
  const complete = (value: string): string => {
    const restorer = new StreamRestorer(store)
    return restorer.push(value) + restorer.flush()
  }
  for await (const chunk of stream) {
    if (chunk.type === 'text-delta' || chunk.type === 'reasoning-delta') {
      const key = `${chunk.type === 'text-delta' ? 't' : 'r'}${chunk.index}`
      let restorer = text.get(key)
      if (restorer === undefined) {
        restorer = new StreamRestorer(store)
        text.set(key, restorer)
      }
      yield { ...chunk, text: restorer.push(chunk.text) }
    } else if (chunk.type === 'tool-call-delta') {
      const key = chunk.id
      let entry = args.get(key)
      if (entry === undefined) {
        entry = { restorer: new StreamRestorer(store), index: chunk.index, id: chunk.id }
        args.set(key, entry)
      }
      yield { ...chunk, argumentsDelta: entry.restorer.push(chunk.argumentsDelta) }
    } else if (chunk.type === 'block-end' && chunk.block.type === 'tool-call') {
      yield { ...chunk, block: { ...chunk.block, arguments: complete(chunk.block.arguments) } }
    } else if (chunk.type === 'block-end' && (chunk.block.type === 'text' || chunk.block.type === 'reasoning')) {
      yield { ...chunk, block: { ...chunk.block, text: complete(chunk.block.text) } }
    } else if (chunk.type === 'finish') {
      for (const tail of tails()) yield tail
      yield chunk
    } else {
      yield chunk
    }
  }
  for (const tail of tails()) yield tail
}

/** The failure of one refused request; its code names why nothing was sent. */
export class RedactionRefusal extends HarnessError {
  /**
   * @param code - `REDACTION_BLOCKED`, `REDACTION_RULE_INVALID`, `REDACTION_FAILED`, or `REDACTION_RECORD_FAILED`.
   * @param message - operator-facing reason; it never quotes request text.
   */
  constructor(code: 'REDACTION_BLOCKED' | 'REDACTION_RULE_INVALID' | 'REDACTION_FAILED' | 'REDACTION_RECORD_FAILED', message: string) {
    super(message, code)
  }
}
