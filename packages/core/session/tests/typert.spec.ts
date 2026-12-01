import { describe, expect, it } from 'vitest'
import { Context } from '@cinlan/cordis'
import SessionStore, { type SessionId } from '@cinlan/clh-session'
import TypertRegistry from '@cinlan/clh-typert-registry'
import { brandString } from '@cinlan/clh-brand'

describe('Session Typert provider', () => {
  it('contributes live Session lookup in either service load order', async () => {
    const ctx = new Context()
    const sessionFiber = ctx.plugin(SessionStore)
    await sessionFiber
    await ctx.plugin(TypertRegistry)
    const session = ctx.sessions.create(brandString<SessionId>('remote-session'))

    const lookup = ctx.typert.lookups.get('session')
    expect(lookup).toMatchObject({
      parameter: 'session',
      wire: 'sessionId',
      resource: 'session',
      hostTypeSymbol: '@cinlan/clh-session#Session',
      wireTypeSymbol: '@cinlan/clh-session/types#SessionId',
    })
    expect(lookup?.resolve(session.id)).toBe(session)

    await sessionFiber.dispose()
    expect(ctx.typert.lookups.get('session')).toBeUndefined()
  })
})
