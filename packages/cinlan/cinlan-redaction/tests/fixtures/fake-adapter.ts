/**
 * A scripted model adapter: every call consumes the next response and records
 * the request it received. Only the provider wire is faked.
 */
import type { Context } from '@cinlan/cordis'
import { LlmAdapter, type GenerateOptions, type StreamChunk, type ToolCallId } from '@cinlan/clh-llm'
import { brandString } from '@cinlan/clh-brand'

/** One scripted response: chunks, a function of the request, or a stream that ends when its signal aborts. */
export type Scripted = readonly StreamChunk[] | ((options: GenerateOptions) => StreamChunk[]) | 'hang'

/** The adapter one boot installed; the test reads what it resolved and received. */
export interface FakeAdapterHandle {
  /** Every request the adapter received, in order, main and auxiliary alike. */
  readonly requests: readonly GenerateOptions[]
  /** Provider and model of every exact-model resolution, one entry per `prepareCall`. */
  readonly prepared: readonly string[]
  /** Runs inside the adapter, before it answers one request. */
  beforeRequest?: (ctx: Context, options: GenerateOptions) => void | Promise<void>
}

/** Chunks of one text reply. */
export function textResponse(text: string): StreamChunk[] {
  return [
    { type: 'block-start', index: 0, blockType: 'text' },
    ...Array.from(text, (char): StreamChunk => ({ type: 'text-delta', index: 0, text: char })),
    { type: 'block-end', index: 0, block: { type: 'text', text } },
    { type: 'usage', usage: { inputTokens: 10, outputTokens: text.length } },
    { type: 'finish', reason: { kind: 'stop' } },
  ]
}

/** Chunks of one tool call whose argument text is split so a placeholder can straddle chunks. */
export function toolCallResponse(callId: string, name: string, args: object, text?: string): StreamChunk[] {
  const id = brandString<ToolCallId>(callId)
  const json = JSON.stringify(args)
  const chunks: StreamChunk[] = []
  let index = 0
  if (text !== undefined) {
    chunks.push(
      { type: 'block-start', index, blockType: 'text' },
      ...Array.from(text, (char): StreamChunk => ({ type: 'text-delta', index, text: char })),
      { type: 'block-end', index, block: { type: 'text', text } },
    )
    index += 1
  }
  chunks.push(
    { type: 'block-start', index, blockType: 'tool-call' },
    { type: 'tool-call-delta', index, id, name, argumentsDelta: json.slice(0, 9) },
    { type: 'tool-call-delta', index, id, name, argumentsDelta: json.slice(9, 17) },
    { type: 'tool-call-delta', index, id, name, argumentsDelta: json.slice(17) },
    { type: 'block-end', index, block: { type: 'tool-call', id, name, arguments: json } },
    { type: 'usage', usage: { inputTokens: 10, outputTokens: 5 } },
    { type: 'finish', reason: { kind: 'tool-calls' } },
  )
  return chunks
}

/** Chunks that end the call with a failure the default retry policy retries. */
export function retryableFailure(): StreamChunk[] {
  return [{ type: 'finish', reason: { kind: 'error', failure: { code: 'RATE_LIMIT', message: 'scripted rate limit' } } }]
}

/**
 * Install a scripted adapter for the `mock` provider route.
 * @param ctx - plugin context supplying `ctx.llm`.
 * @param script - one response per call, consumed in order.
 * @param handle - receives what the adapter resolved and was asked.
 */
export function installFakeAdapter(
  ctx: Context, script: Scripted[], handle: FakeAdapterHandle & { requests: GenerateOptions[]; prepared: string[] },
): void {
  ctx.effect(() => ctx.llm.registerAdapter(['mock'], new (class extends LlmAdapter {
    override prepareCall(provider: string, model: string, signal?: AbortSignal): ReturnType<LlmAdapter['prepareCall']> {
      handle.prepared.push(`${provider}/${model}`)
      return super.prepareCall(provider, model, signal)
    }

    override async * stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
      handle.requests.push(options)
      await handle.beforeRequest?.(ctx, options)
      const entry = script.shift()
      if (entry === undefined) throw new Error('fake adapter: script exhausted')
      if (entry === 'hang') {
        await new Promise<void>((resolve) => {
          if (options.signal === undefined || options.signal.aborted) {
            resolve()
            return
          }
          options.signal.addEventListener('abort', () => { resolve() }, { once: true })
        })
        return
      }
      for (const chunk of typeof entry === 'function' ? entry(options) : entry) yield chunk
    }
  })()), 'cinlan-redaction-test.fake-adapter')
}
