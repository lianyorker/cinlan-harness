/**
 * How the redaction listener sits in the `llm/stream` waterfall: listeners on
 * either side of it run once per call on the request as written, and a
 * rewritten request is dispatched under the call the loop prepared beforehand.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@cinlan/cordis'
import { createUserMessage, LlmAdapter, type GenerateOptions, type StreamChunk } from '@cinlan/clh-llm'
import LlmRuntime from '@cinlan/clh-llm'
import { deepFreeze } from '@cinlan/clh-util-values'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CinlanRedaction from '../src/index.ts'

const SECRET = 'sk-abcdefghijklmnopqrstuvwxyz0123456789'
const PLACEHOLDER = /\{\{API_KEY_[a-z2-7]{8}\}\}/u

/** A model route that answers with its own name and remembers what it resolved and received. */
class TagAdapter extends LlmAdapter {
  readonly received: GenerateOptions[] = []
  readonly prepared: string[] = []

  constructor(readonly tag: string) {
    super()
  }

  override prepareCall(provider: string, model: string, signal?: AbortSignal): ReturnType<LlmAdapter['prepareCall']> {
    this.prepared.push(`${provider}/${model}`)
    return super.prepareCall(provider, model, signal)
  }

  override async * stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    this.received.push(options)
    yield { type: 'text-delta', index: 0, text: this.tag }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}

/** The request text of one model call. */
function text(options: GenerateOptions): string {
  return JSON.stringify([options.system ?? '', options.messages])
}

/** A request as the loop builds it: deep-frozen, with a secret in the last message. */
function request(): GenerateOptions {
  return deepFreeze({
    provider: 'mock', model: 'm',
    messages: [createUserMessage({ content: [{ type: 'text', text: `call with ${SECRET}` }], source: { kind: 'user' } })],
  })
}

let home: string | undefined
const composed: Context[] = []

afterEach(async () => {
  for (const ctx of composed.splice(0).reverse()) await ctx.fiber.dispose()
  vi.unstubAllEnvs()
  if (home !== undefined) rmSync(home, { recursive: true, force: true })
  home = undefined
})

/** Compose the model runtime and the redaction service over a scratch Harness home. */
async function compose(config: { secrets: boolean }): Promise<Context> {
  home = mkdtempSync(join(tmpdir(), 'clh-redaction-route-'))
  vi.stubEnv('CLH_HOME', home)
  const ctx = new Context()
  await ctx.plugin(LlmRuntime)
  await ctx.plugin(CinlanRedaction, { secrets: config.secrets, personal: false })
  composed.push(ctx)
  return ctx
}

/** Read one stream to its end. */
async function drain(stream: AsyncIterable<StreamChunk>): Promise<void> {
  for await (const _chunk of stream) { /* drain */ }
}

describe('the redaction listener in the llm/stream waterfall', () => {
  it('lets a listener before it and a listener after it each run once per call, on the request as written', async () => {
    const ctx = await compose({ secrets: true })
    const adapter = new TagAdapter('route')
    ctx.llm.registerAdapter(['mock'], adapter)
    const before: string[] = []
    const after: string[] = []
    // Registered later and prepended, this listener sits before the redaction listener.
    ctx.on('llm/stream', (options, next) => {
      before.push(text(options))
      return next()
    }, { prepend: true })
    ctx.on('llm/stream', (options, next) => {
      after.push(text(options))
      return next()
    })

    const sent = request()
    await drain(ctx.llm.stream(sent))

    const written = text(sent)
    expect(before).toEqual([written])
    expect(after).toEqual([written])
    expect(adapter.received).toHaveLength(1)
    expect(adapter.prepared).toEqual(['mock/m'])
    expect(text(adapter.received[0]!)).not.toContain(SECRET)
    expect(text(adapter.received[0]!)).toMatch(PLACEHOLDER)
  })

  it('hands the adapter the request itself when nothing in it is redacted', async () => {
    const ctx = await compose({ secrets: false })
    const adapter = new TagAdapter('route')
    ctx.llm.registerAdapter(['mock'], adapter)
    const sent = request()
    await drain(ctx.llm.stream(sent))
    expect(adapter.received).toHaveLength(1)
    expect(text(adapter.received[0]!)).toBe(text(sent))
    expect(adapter.received[0]!.messages).toBe(sent.messages)
  })

  it('dispatches the rewritten request under the call prepared before the route changed adapters', async () => {
    const ctx = await compose({ secrets: true })
    const first = new TagAdapter('first')
    const release = ctx.llm.registerAdapter(['mock'], first)
    const prepared = await ctx.llm.prepareCall({ provider: 'mock', model: 'm' })
    // The route moves to another adapter generation after the call was prepared.
    release()
    const second = new TagAdapter('second')
    ctx.llm.registerAdapter(['mock'], second)

    const chunks: StreamChunk[] = []
    for await (const chunk of prepared.stream(request())) chunks.push(chunk)

    expect(chunks[0]).toMatchObject({ type: 'text-delta', text: 'first' })
    expect(first.received).toHaveLength(1)
    expect(second.received).toHaveLength(0)
    expect(first.prepared).toEqual(['mock/m'])
    expect(text(first.received[0]!)).not.toContain(SECRET)
    expect(text(first.received[0]!)).toMatch(PLACEHOLDER)
  })
})
