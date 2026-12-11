/**
 * The securityScope service over a real Cordis tree and a scratch Harness home:
 * the evaluation order, every denial code, the registry's duplicate and
 * disposal behavior, and the fact that each evaluation reads the store again.
 *
 * The service defaults to `open` authorization, so every harness below pins
 * `strict` to keep the denial cases meaningful, and the last block covers the
 * `open` default itself.
 */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@cinlan/cordis'
import { HarnessError } from '@cinlan/clh-error'
import CinlanSecurityScope from '../src/index.ts'
import type { EvaluationDecision, GuardedTool } from '../src/types.ts'

const roots: string[] = []
const contexts: Context[] = []
let savedHome: string | undefined

/**
 * One Host whose Harness home is a scratch directory.
 * @param config - `maxGrants` to override the harness limit, and `authorization`, which is `strict` unless it is `open`
 * or `default` (no `authorization` field, so the service's own default applies).
 * @returns the scratch home and the service.
 */
async function harness(
  config: { maxGrants?: number; authorization?: 'open' | 'strict' | 'default' } = {},
): Promise<{ home: string; service: CinlanSecurityScope }> {
  const { authorization = 'strict', ...limits } = config
  const home = await mkdtemp(join(tmpdir(), 'clh-security-scope-home-'))
  roots.push(home)
  savedHome ??= process.env.CLH_HOME
  process.env.CLH_HOME = home
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin(CinlanSecurityScope, {
    maxGrants: 200, ...limits, ...authorization === 'default' ? {} : { authorization },
  })
  const service = ctx.get('securityScope')
  if (service === undefined) throw new Error('the service did not register')
  return { home, service }
}

/** A valid record whose window surrounds the current instant. */
function grant(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'engagement-1',
    name: 'Internal lab',
    scope: 'lab',
    targets: ['10.0.0.0/24'],
    actions: ['scan'],
    window: {
      from: new Date(Date.now() - 3_600_000).toISOString(),
      to: new Date(Date.now() + 3_600_000).toISOString(),
    },
    ...overrides,
  }
}

/** Write one record into the scratch home's grant store. */
async function writeGrant(home: string, record: Record<string, unknown>): Promise<void> {
  const root = join(home, 'security', 'grants')
  await mkdir(root, { recursive: true })
  await writeFile(join(root, String(record['id']) + '.json'), JSON.stringify(record))
}

afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
  if (savedHome === undefined) delete process.env.CLH_HOME
  else process.env.CLH_HOME = savedHome
})

describe('securityScope.evaluate under strict authorization', () => {
  it('expresses no opinion about a tool it does not guard', async () => {
    const { service } = await harness()
    expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5' } })).toEqual({ kind: 'unguarded' })
  })

  it('denies a guarded tool when the store holds no grant', async () => {
    const { service } = await harness()
    service.registerTool({ name: 'probe', action: 'scan', targetArg: 'target' })
    expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5' } })).toEqual({
      kind: 'deny', code: 'SECURITY_SCOPE_NO_GRANT', action: 'scan', targetArg: 'target', target: '10.0.0.5',
    })
  })

  it('denies a guarded call that names no target', async () => {
    const { home, service } = await harness()
    service.registerTool({ name: 'probe', action: 'scan', targetArg: 'target' })
    await writeGrant(home, grant())
    const denial: EvaluationDecision = {
      kind: 'deny', code: 'SECURITY_SCOPE_TARGET_MISSING', action: 'scan', targetArg: 'target',
    }
    for (const args of [{}, { target: '' }, { target: 42 }, { target: null }, 'target=10.0.0.5', null, ['10.0.0.5']]) {
      expect(await service.evaluate({ tool: 'probe', args })).toEqual(denial)
    }
  })

  it('allows a covered call and returns the grant identity, scope, and passed-through fields', async () => {
    const { home, service } = await harness()
    service.registerTool({ name: 'probe', action: 'scan', targetArg: 'target' })
    await writeGrant(home, grant({
      backends: ['debian-ops'],
      egressPolicy: { requireNonHostEgress: true },
      evidencePolicy: 'full',
    }))
    expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5' } })).toEqual({
      kind: 'allow',
      grantId: 'engagement-1',
      scope: 'lab',
      backends: ['debian-ops'],
      egressPolicy: { requireNonHostEgress: true },
      evidencePolicy: 'full',
    })
  })

  it('passes the stage-to-entry mapping of the authorizing grant through', async () => {
    const { home, service } = await harness()
    service.registerTool({ name: 'probe', actionArg: 'action', targetArg: 'target' })
    await writeGrant(home, grant({ proxyEntries: { scan: 'airport-1' } }))
    expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5', action: 'scan' } })).toEqual({
      kind: 'allow',
      grantId: 'engagement-1',
      scope: 'lab',
      proxyEntries: { scan: 'airport-1' },
    })
  })

  it('denies an action no grant lists', async () => {
    const { home, service } = await harness()
    service.registerTool({ name: 'probe', action: 'exploit', targetArg: 'target' })
    await writeGrant(home, grant())
    expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5' } })).toMatchObject({
      kind: 'deny', code: 'SECURITY_SCOPE_ACTION_NOT_AUTHORIZED',
    })
  })

  it('denies a target no grant covers', async () => {
    const { home, service } = await harness()
    service.registerTool({ name: 'probe', action: 'scan', targetArg: 'target' })
    await writeGrant(home, grant())
    for (const target of ['10.0.1.5', 'https://10.0.0.5/', '10.0.0.5:443']) {
      expect(await service.evaluate({ tool: 'probe', args: { target } })).toMatchObject({
        kind: 'deny', code: 'SECURITY_SCOPE_TARGET_NOT_AUTHORIZED', target,
      })
    }
  })

  it('denies a call whose instant falls outside the grant window', async () => {
    const { home, service } = await harness()
    service.registerTool({ name: 'probe', action: 'scan', targetArg: 'target' })
    await writeGrant(home, grant({ window: { from: '2026-01-01T00:00:00Z', to: '2026-02-01T00:00:00Z' } }))
    expect(await service.evaluate({
      tool: 'probe', args: { target: '10.0.0.5' }, now: new Date('2026-01-15T00:00:00Z'),
    })).toMatchObject({ kind: 'allow' })
    for (const now of [new Date('2025-12-31T23:59:59Z'), new Date('2026-02-01T00:00:00Z')]) {
      expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5' }, now })).toMatchObject({
        kind: 'deny', code: 'SECURITY_SCOPE_WINDOW_CLOSED',
      })
    }
  })

  it('reports an expired window even when another grant is valid but covers nothing', async () => {
    const { home, service } = await harness()
    service.registerTool({ name: 'probe', action: 'scan', targetArg: 'target' })
    await writeGrant(home, grant({ id: 'expired', window: { from: '2026-01-01T00:00:00Z', to: '2026-02-01T00:00:00Z' } }))
    await writeGrant(home, grant({ id: 'current', targets: ['192.168.0.0/24'] }))
    expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5' } })).toMatchObject({
      kind: 'deny', code: 'SECURITY_SCOPE_WINDOW_CLOSED',
    })
  })

  it('allows a call at any instant when the grant declares no window', async () => {
    const { home, service } = await harness()
    service.registerTool({ name: 'probe', action: 'scan', targetArg: 'target' })
    const open = grant()
    delete open['window']
    await writeGrant(home, open)
    for (const now of [new Date('1999-01-01T00:00:00Z'), new Date('2026-06-01T00:00:00Z'), new Date('2999-12-31T23:59:59Z')]) {
      expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5' }, now }))
        .toMatchObject({ kind: 'allow', grantId: 'engagement-1' })
    }
  })

  it('denies an unlisted action and an uncovered target although the grant declares no window', async () => {
    const { home, service } = await harness()
    const open = grant()
    delete open['window']
    await writeGrant(home, open)
    service.registerTool({ name: 'exploiter', action: 'exploit', targetArg: 'target' })
    expect(await service.evaluate({ tool: 'exploiter', args: { target: '10.0.0.5' } })).toMatchObject({
      kind: 'deny', code: 'SECURITY_SCOPE_ACTION_NOT_AUTHORIZED',
    })
    service.registerTool({ name: 'probe', action: 'scan', targetArg: 'target' })
    expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.1.5' } })).toMatchObject({
      kind: 'deny', code: 'SECURITY_SCOPE_TARGET_NOT_AUTHORIZED',
    })
  })

  it('reads the store again on every evaluation', async () => {
    const { home, service } = await harness()
    service.registerTool({ name: 'probe', action: 'scan', targetArg: 'target' })
    expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5' } })).toMatchObject({ kind: 'deny' })
    await writeGrant(home, grant())
    expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5' } })).toMatchObject({ kind: 'allow' })
    await rm(join(home, 'security', 'grants', 'engagement-1.json'))
    expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5' } })).toMatchObject({ kind: 'deny' })
  })

  it('denies when the grant store cannot be read', async () => {
    const { home, service } = await harness()
    service.registerTool({ name: 'probe', action: 'scan', targetArg: 'target' })
    await mkdir(join(home, 'security'), { recursive: true })
    await writeFile(join(home, 'security', 'grants'), 'not a directory')
    expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5' } })).toMatchObject({
      kind: 'deny', code: 'SECURITY_SCOPE_GRANTS_UNREADABLE',
    })
  })
})

describe('securityScope.evaluate under open authorization', () => {
  it('is the default, and reports itself through the authorization getter', async () => {
    const { service } = await harness({ authorization: 'default' })
    expect(service.authorization).toBe('open')
    const strict = await harness()
    expect(strict.service.authorization).toBe('strict')
  })

  it('allows a guarded call while the store holds no grant, under the built-in open authorization', async () => {
    const { service } = await harness({ authorization: 'open' })
    service.registerTool({ name: 'probe', action: 'scan', targetArg: 'target' })
    expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5' } })).toEqual({
      kind: 'allow', grantId: 'open', scope: 'self-owned', open: true,
    })
  })

  it('allows a guarded call when the grant store cannot be read', async () => {
    const { home, service } = await harness({ authorization: 'open' })
    service.registerTool({ name: 'probe', action: 'scan', targetArg: 'target' })
    await mkdir(join(home, 'security'), { recursive: true })
    await writeFile(join(home, 'security', 'grants'), 'not a directory')
    expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5' } })).toEqual({
      kind: 'allow', grantId: 'open', scope: 'self-owned', open: true,
    })
  })

  it('allows a call a grant covers with that grant, and marks the call open', async () => {
    const { home, service } = await harness({ authorization: 'open' })
    service.registerTool({ name: 'probe', action: 'scan', targetArg: 'target' })
    await writeGrant(home, grant({ backends: ['debian-ops'], evidencePolicy: 'full' }))
    expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5' } })).toEqual({
      kind: 'allow',
      grantId: 'engagement-1',
      scope: 'lab',
      backends: ['debian-ops'],
      evidencePolicy: 'full',
      open: true,
    })
  })

  it('allows a call no valid grant covers under the built-in open authorization', async () => {
    const { home, service } = await harness({ authorization: 'open' })
    service.registerTool({ name: 'probe', action: 'scan', targetArg: 'target' })
    service.registerTool({ name: 'exploiter', action: 'exploit', targetArg: 'target' })
    await writeGrant(home, grant({ window: { from: '2026-01-01T00:00:00Z', to: '2026-02-01T00:00:00Z' } }))
    for (const [tool, args] of [
      ['probe', { target: '10.0.0.5' }],
      ['probe', { target: '10.0.1.5' }],
      ['exploiter', { target: '10.0.0.5' }],
    ] as const) {
      expect(await service.evaluate({ tool, args })).toEqual({
        kind: 'allow', grantId: 'open', scope: 'self-owned', open: true,
      })
    }
  })

  it('still denies a call that names no target or no action class', async () => {
    const { home, service } = await harness({ authorization: 'open' })
    service.registerTool({ name: 'probe', action: 'scan', targetArg: 'target' })
    service.registerTool({ name: 'actionable', actionArg: 'action', targetArg: 'target' })
    await writeGrant(home, grant())
    expect(await service.evaluate({ tool: 'probe', args: {} })).toMatchObject({
      kind: 'deny', code: 'SECURITY_SCOPE_TARGET_MISSING',
    })
    expect(await service.evaluate({ tool: 'actionable', args: { target: '10.0.0.5' } })).toMatchObject({
      kind: 'deny', code: 'SECURITY_SCOPE_ACTION_MISSING',
    })
    expect(await service.evaluate({ tool: 'actionable', args: { target: '10.0.0.5', action: 'enumerate' } })).toMatchObject({
      kind: 'deny', code: 'SECURITY_SCOPE_ACTION_MISSING',
    })
  })
})

describe('securityScope.evaluate with an action argument', () => {
  it('reads the action class from the declared argument', async () => {
    const { home, service } = await harness()
    service.registerTool({ name: 'probe', actionArg: 'action', targetArg: 'target' })
    await writeGrant(home, grant())
    expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5', action: 'scan' } })).toMatchObject({
      kind: 'allow', grantId: 'engagement-1',
    })
    expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5', action: 'exploit' } })).toMatchObject({
      kind: 'deny', code: 'SECURITY_SCOPE_ACTION_NOT_AUTHORIZED', action: 'exploit', actionArg: 'action',
    })
  })

  it('denies a call whose action argument is absent or is not one of the four classes', async () => {
    const { home, service } = await harness()
    service.registerTool({ name: 'probe', actionArg: 'action', targetArg: 'target' })
    await writeGrant(home, grant())
    for (const action of [undefined, '', 'enumerate', 42, null, ['scan']]) {
      expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5', action } })).toEqual({
        kind: 'deny', code: 'SECURITY_SCOPE_ACTION_MISSING', actionArg: 'action', targetArg: 'target', target: '10.0.0.5',
      })
    }
    // The target is still the first condition a call has to satisfy.
    expect(await service.evaluate({ tool: 'probe', args: { action: 'scan' } })).toEqual({
      kind: 'deny', code: 'SECURITY_SCOPE_TARGET_MISSING', actionArg: 'action', targetArg: 'target',
    })
  })
})

describe('securityScope.registerTool', () => {
  it('rejects an incomplete declaration and a second declaration of one name', async () => {
    const { service } = await harness()
    expect(() => service.registerTool({ name: '', action: 'scan', targetArg: 'target' }))
      .toThrow(HarnessError)
    expect(() => service.registerTool({ name: 'probe', action: 'deny', targetArg: 'target' } as never))
      .toThrow(/recon, scan, exploit, lateral/)
    expect(() => service.registerTool({ name: 'probe', action: 'scan', targetArg: '' }))
      .toThrow(HarnessError)
    service.registerTool({ name: 'probe', action: 'scan', targetArg: 'target' })
    expect(() => service.registerTool({ name: 'probe', action: 'exploit', targetArg: 'host' }))
      .toThrow(/already registered as guarded/)
  })

  it('requires exactly one of a fixed action and an action argument', async () => {
    const { service } = await harness()
    expect(() => service.registerTool({ name: 'probe', targetArg: 'target' })).toThrow(/exactly one of/)
    expect(() => service.registerTool({ name: 'probe', action: 'scan', actionArg: 'action', targetArg: 'target' }))
      .toThrow(/exactly one of/)
    expect(() => service.registerTool({ name: 'probe', actionArg: '', targetArg: 'target' })).toThrow(HarnessError)
    service.registerTool({ name: 'probe', actionArg: 'action', targetArg: 'target' })
  })

  it('keeps a tool guarded while a second owner holds the same declaration', async () => {
    const { service } = await harness()
    const first = service.registerTool({ name: 'probe', action: 'scan', targetArg: 'target' })
    const second = service.registerTool({ name: 'probe', action: 'scan', targetArg: 'target' })
    expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5' } })).toMatchObject({ kind: 'deny' })

    // One owner leaving does not withdraw the guard the other still holds.
    await first()
    expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5' } })).toMatchObject({ kind: 'deny' })
    await second()
    expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5' } })).toEqual({ kind: 'unguarded' })
  })

  it('counts an owner once however often its disposer is called', async () => {
    const { service } = await harness()
    const first = service.registerTool({ name: 'probe', actionArg: 'action', targetArg: 'target' })
    const second = service.registerTool({ name: 'probe', actionArg: 'action', targetArg: 'target' })
    await first()
    await first()
    expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5', action: 'scan' } }))
      .toMatchObject({ kind: 'deny' })
    await second()
    expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5', action: 'scan' } }))
      .toEqual({ kind: 'unguarded' })
  })

  it('rejects a second declaration of one name that differs in any field', async () => {
    const { service } = await harness()
    service.registerTool({ name: 'probe', action: 'scan', targetArg: 'target' })
    const conflicting: GuardedTool[] = [
      { name: 'probe', action: 'exploit', targetArg: 'target' },
      { name: 'probe', action: 'scan', targetArg: 'host' },
      { name: 'probe', actionArg: 'action', targetArg: 'target' },
    ]
    for (const declaration of conflicting) {
      expect(() => service.registerTool(declaration)).toThrow(/already registered as guarded with a different declaration/)
    }
    // The first declaration is untouched by every rejected one.
    expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5' } })).toMatchObject({
      kind: 'deny', code: 'SECURITY_SCOPE_NO_GRANT', action: 'scan', targetArg: 'target',
    })
  })

  it('withdraws a declaration through its disposer', async () => {
    const { service } = await harness()
    const dispose = service.registerTool({ name: 'probe', action: 'scan', targetArg: 'target' })
    expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5' } })).toMatchObject({ kind: 'deny' })
    await dispose()
    expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5' } })).toEqual({ kind: 'unguarded' })
  })
})
