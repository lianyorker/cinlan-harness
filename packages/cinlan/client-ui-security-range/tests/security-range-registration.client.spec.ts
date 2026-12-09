// @vitest-environment jsdom
/**
 * Registration behavior of the security research panel's right-column pages:
 * the two tab types and their bodies live only while the on-screen Session
 * runs the security-research preset, a preset change withdraws them, and a
 * page whose endpoint the current Peer may not call shows the denied notice
 * instead of its reading body.
 */
import { Context } from '@cinlan/cordis'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { createSnapshotStore } from '@cinlan/clh-client-store'
import type { SnapshotStore } from '@cinlan/clh-client-store'
import { LocaleRuntime } from '@cinlan/clh-client-locale/client'
import { SlotRegistry } from '@cinlan/clh-client-ui-renderer/client'
import { TestRemote, staticAccessPlugin } from '@cinlan/clh-client-test-runtime'
import { DeniedTab } from '../src/client/DeniedTab.tsx'
import { registerInject, registerSecurityRange } from '../src/client/register.ts'
import { ScoreDetailTab } from '../src/client/ScoreDetailTab.tsx'
import { SCORE_DETAIL_ID, TARGET_DETAIL_ID } from '../src/client/sidebar-definitions.ts'
import { TargetDetailTab } from '../src/client/TargetDetailTab.tsx'

/** One assembled registration: the on-screen Session, its projected preset, and the tab-type registry double. */
interface Bench {
  /** The Session the right column names as on screen. */
  readonly mounted: SnapshotStore<string | undefined>
  /** The preset the on-screen Session projects. */
  readonly preset: SnapshotStore<unknown>
  /** Every tab type the registration registered. */
  readonly registered: readonly { readonly id: string; readonly dispose: ReturnType<typeof vi.fn> }[]
  /** The body registered under one tab type's id. */
  bodyOf(id: string): unknown
}

/**
 * Mount the registration on a real Context with the production slot registry.
 * @param options - the access answers, and whether a Session starts on screen.
 * @returns the assembled bench.
 */
async function bench(options: { allows?: (action: string) => boolean; onScreen?: boolean } = {}): Promise<Bench> {
  const ctx = new Context()
  onTestFinished(() => { void ctx.fiber.dispose() })
  ctx.provide('locale', new LocaleRuntime(ctx))
  await ctx.plugin(SlotRegistry).await()
  ctx.slots.register({
    name: 'root',
    children: {
      main: { kind: 'keyed', scope: 'root' },
      'sidebar.panellist': { kind: 'list', scope: 'root' },
      'sidebar.right.pane.tab': { kind: 'keyed', scope: 'session' },
    },
  } as never, () => null)
  new TestRemote(ctx, { securityRange: new Proxy({}, { get: () => async () => ({ ok: true, value: undefined }) }) })
  await ctx.plugin(staticAccessPlugin(options.allows ?? (() => true))).await()
  const mounted = createSnapshotStore<string | undefined>(options.onScreen === false ? undefined : 'session-1')
  const preset = createSnapshotStore<unknown>(undefined)
  ctx.provide('sessions', {
    binding: (sessionId: string) => sessionId === 'session-1'
      ? { session: { projections: { faceOf: () => preset } } }
      : undefined,
  } as never)
  ctx.provide('sidebarRight', { mounted } as never)
  const registered: { id: string; dispose: ReturnType<typeof vi.fn> }[] = []
  ctx.provide('sidebarRightTabs', {
    register: (definition: { readonly id: string }) => {
      const dispose = vi.fn()
      registered.push({ id: definition.id, dispose })
      return dispose
    },
  } as never)
  ctx.provide('uiWorkspace', { startSession: vi.fn() } as never)
  await ctx.plugin({ inject: [...registerInject], apply: registerSecurityRange }).await()
  return {
    mounted,
    preset,
    registered,
    bodyOf: id => ctx.slots.entries('sidebar.right.pane.tab').find(entry => entry.options.key === id)?.component,
  }
}

describe('right-column pages of the security research panel', () => {
  it('registers both pages while the on-screen Session runs the security-research preset', async () => {
    const b = await bench()

    b.preset.set('security-research')

    expect(b.registered.map(entry => entry.id)).toEqual([TARGET_DETAIL_ID, SCORE_DETAIL_ID])
    expect(b.bodyOf(TARGET_DETAIL_ID)).toBe(TargetDetailTab)
    expect(b.bodyOf(SCORE_DETAIL_ID)).toBe(ScoreDetailTab)
  })

  it('registers no page while the on-screen Session runs another preset', async () => {
    const b = await bench()

    b.preset.set('default')

    expect(b.registered).toEqual([])
    expect(b.bodyOf(TARGET_DETAIL_ID)).toBeUndefined()
  })

  it('registers no page while no Session is on screen', async () => {
    const b = await bench({ onScreen: false })

    expect(b.registered).toEqual([])
  })

  it('withdraws both pages when the on-screen Session changes its preset', async () => {
    const b = await bench()
    b.preset.set('security-research')
    expect(b.registered).toHaveLength(2)

    b.preset.set('default')

    expect(b.registered.map(entry => entry.dispose.mock.calls.length)).toEqual([1, 1])
    expect(b.bodyOf(TARGET_DETAIL_ID)).toBeUndefined()
    expect(b.bodyOf(SCORE_DETAIL_ID)).toBeUndefined()
  })

  it('withdraws both pages when the on-screen Session is replaced', async () => {
    const b = await bench()
    b.preset.set('security-research')

    b.mounted.set('session-2')

    expect(b.registered.map(entry => entry.dispose.mock.calls.length)).toEqual([1, 1])
    expect(b.bodyOf(TARGET_DETAIL_ID)).toBeUndefined()
  })

  it('shows the denied notice while one endpoint a page reads is not accessible', async () => {
    const b = await bench({ allows: action => action !== 'securityRange/listFindings' })

    b.preset.set('security-research')

    expect(b.bodyOf(TARGET_DETAIL_ID)).toBe(DeniedTab)
    expect(b.bodyOf(SCORE_DETAIL_ID)).toBe(ScoreDetailTab)
  })
})
