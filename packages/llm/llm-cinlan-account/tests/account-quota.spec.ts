/** Account-route quota classification stays separate from API-key and third-party quota. */
import { Context } from '@cinlan/cordis'
import { BlockAssembler, LlmRuntime } from '@cinlan/clh-llm'
import { accountStub } from '../../../account/cinlan-account/tests/account-stub.ts'
import * as ApiKey from '@cinlan/clh-llm-cinlan-api-key'
import { afterEach, expect, it, vi } from 'vitest'
import * as Account from '../src/index.ts'
import DeepSeekAuth from '@cinlan/clh-cinlan-auth'

const contexts: Context[] = []
afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

/** Fail the model listing request fast, so either route serves its bundled catalog and each call gets a fresh Messages response. */
function messagesOnly(response: () => Response) {
  return (input: string | URL | Request): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input)
    return Promise.resolve(url.pathname === '/models' ? new Response(null, { status: 404 }) : response())
  }
}

/** Drive one streamed request through the runtime and return its terminal failure. */
async function finishOf(ctx: Context, provider: string) {
  const assembler = new BlockAssembler()
  for await (const chunk of ctx.llm.stream({ provider, model: 'cinlan-flash', messages: [] })) assembler.push(chunk)
  return assembler.finish
}

/** Mount the shared runtime plus the one credential plugin that owns `provider`. */
async function routeFor(token: string | undefined, provider: 'cinlan-account' | 'cinlan-official'): Promise<Context> {
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin(LlmRuntime)
  ctx.provide('cinlanAccount', accountStub({ token: () => token }))
  await ctx.plugin(DeepSeekAuth)
  await ctx.plugin(provider === 'cinlan-account' ? Account : ApiKey)
  return ctx
}

it.each([
  { provider: 'cinlan-account', apiKey: '', code: 'ACCOUNT_QUOTA' },
  { provider: 'cinlan-account', apiKey: 'fixture-api-key', code: 'ACCOUNT_QUOTA' },
  { provider: 'cinlan-official', apiKey: 'fixture-api-key', code: 'QUOTA' },
] as const)('reports a 402 balance rejection on $provider with apiKey "$apiKey" as $code', async ({ provider, apiKey, code }) => {
  vi.stubEnv('DEEPSEEK_API_KEY', apiKey)
  const ctx = await routeFor('account-token', provider)
  vi.spyOn(globalThis, 'fetch').mockImplementation(messagesOnly(() => new Response(JSON.stringify({
    error: { code: 'insufficient_balance', message: 'Insufficient balance' },
  }), { status: 402 })))
  await expect(finishOf(ctx, provider)).resolves.toMatchObject({ kind: 'error', failure: { code } })
})

it('reports an in-band account balance stream error as ACCOUNT_QUOTA', async () => {
  vi.stubEnv('DEEPSEEK_API_KEY', 'fixture-api-key')
  const ctx = await routeFor('account-token', 'cinlan-account')
  vi.spyOn(globalThis, 'fetch').mockImplementation(messagesOnly(() => new Response(
    'event: error\ndata: {"type":"error","error":{"type":"invalid_request_error","code":"insufficient_balance","message":"Insufficient balance"}}\n\n',
    { status: 200 },
  )))
  await expect(finishOf(ctx, 'cinlan-account')).resolves.toMatchObject({
    kind: 'error', failure: { code: 'ACCOUNT_QUOTA' },
  })
})

it('still expires the stored credential on an account-route 401', async () => {
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin(LlmRuntime)
  const rejectToken = vi.fn(async (_token: string): Promise<void> => {})
  ctx.provide('cinlanAccount', accountStub({ token: () => 'account-token', reject: rejectToken }))
  await ctx.plugin(DeepSeekAuth)
  await ctx.plugin(Account)
  vi.spyOn(globalThis, 'fetch').mockImplementation(messagesOnly(() => new Response('Unauthorized', { status: 401 })))
  await expect(finishOf(ctx, 'cinlan-account')).resolves.toMatchObject({
    kind: 'error', failure: { code: 'ACCOUNT_TOKEN_INVALID' },
  })
  expect(rejectToken.mock.calls).toEqual([['account-token']])
})
