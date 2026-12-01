/** Where a credential may be sent: absolute destinations, and the deployment of a kind no model route connected. */
import { afterEach, describe, expect, it } from 'vitest'
import { disposeMounted, mount, request, summary } from './harness.ts'

afterEach(disposeMounted)

describe('absolute destinations', () => {
  const ROUTE = 'https://route.cinlan.test/anthropic'

  it('offers a kind for a URL under the origin of its deployment', async () => {
    const ctx = await mount()
    ctx.effect(() => ctx.cinlanAuth.connect('api-key', 'cinlan-official', () => ({ baseURL: ROUTE })))
    const url = 'https://route.cinlan.test/anthropic/v1/models'
    expect(summary(ctx.cinlanAuth.candidates(request({ billing: 'api-key', destination: { url } })))).toEqual([`api-key ${url}`])
  })

  it.each([
    'https://other.cinlan.test/anthropic/v1/models',
    'http://route.cinlan.test/anthropic/v1/models',
    'https://user:secret@route.cinlan.test/anthropic/v1/models',
  ])('offers no kind for %s, which is outside the deployment or embeds credentials', async (url) => {
    const ctx = await mount()
    ctx.effect(() => ctx.cinlanAuth.connect('api-key', 'cinlan-official', () => ({ baseURL: ROUTE })))
    expect(ctx.cinlanAuth.candidates(request({ billing: 'api-key', destination: { url } }))).toEqual([])
  })

  it('marks a kind unresolved for a destination that is no URL', async () => {
    const ctx = await mount()
    expect(ctx.cinlanAuth.candidates(request({ billing: 'api-key', destination: { url: 'not a url' } })))
      .toMatchObject([{ kind: 'api-key', unresolved: 'connection' }])
  })
})

describe('the account deployment without a connected account route', () => {
  it.each([[{}], [{ DEEPSEEK_BASE_URL: '' }]])('is the official API for environment %j', async (environment) => {
    const ctx = await mount({ environment })
    expect(summary(ctx.cinlanAuth.candidates(request({ billing: 'account' })))).toEqual(['account https://api.cinlan.com/v1/tools/search'])
  })

  it('is the origin DEEPSEEK_BASE_URL names', async () => {
    const ctx = await mount({ environment: { DEEPSEEK_BASE_URL: 'https://gateway.cinlan.test/anthropic' } })
    expect(summary(ctx.cinlanAuth.candidates(request({ billing: 'account' })))).toEqual(['account https://gateway.cinlan.test/v1/tools/search'])
  })

  it.each(['not a url', 'ftp://gateway.cinlan.test', 'https://user:secret@gateway.cinlan.test'])(
    'is unresolved for DEEPSEEK_BASE_URL=%s, naming the deployment', async (value) => {
      const ctx = await mount({ environment: { DEEPSEEK_BASE_URL: value } })
      const [entry] = ctx.cinlanAuth.candidates(request({ billing: 'account' }))
      expect(entry).toMatchObject({ kind: 'account', unresolved: 'deployment' })
      expect(entry).toHaveProperty('error', expect.any(Error))
    })

  it('does not move the API key, which stays at the official API', async () => {
    const ctx = await mount({ environment: { DEEPSEEK_BASE_URL: 'https://gateway.cinlan.test/anthropic' } })
    expect(summary(ctx.cinlanAuth.candidates(request({ billing: 'api-key' })))).toEqual(['api-key https://api.cinlan.com/v1/tools/search'])
  })
})
