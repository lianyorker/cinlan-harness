/**
 * The engagement selection owner's behavior: the write the panel's selector
 * performs, and the settle that keeps, falls back, or clears the selection
 * against the ids a fresh listing holds.
 */
import { describe, expect, it, vi } from 'vitest'
import { createEngagementSelection } from '../src/client/selection.ts'

describe('engagement selection owner', () => {
  it('records the engagement the selector picked and tells its subscribers', () => {
    const owner = createEngagementSelection()
    const listener = vi.fn()
    const stop = owner.source.subscribe(listener)

    owner.select('ctf')

    expect(owner.source.getSnapshot().engagementId).toBe('ctf')
    expect(listener).toHaveBeenCalled()
    stop()
  })

  it('keeps the current engagement while a fresh listing still holds it', () => {
    const owner = createEngagementSelection()
    owner.select('ctf')

    owner.settle(['lab', 'ctf'])

    expect(owner.source.getSnapshot().engagementId).toBe('ctf')
  })

  it('falls back to the first listed engagement when the current one is gone', () => {
    const owner = createEngagementSelection()
    owner.select('ctf')

    owner.settle(['lab', 'audit'])

    expect(owner.source.getSnapshot().engagementId).toBe('lab')
  })

  it('selects the first listed engagement while nothing is selected yet', () => {
    const owner = createEngagementSelection()

    owner.settle(['lab', 'ctf'])

    expect(owner.source.getSnapshot().engagementId).toBe('lab')
  })

  it('clears the selection when the listing holds no engagement', () => {
    const owner = createEngagementSelection()
    owner.select('lab')

    owner.settle([])

    expect(owner.source.getSnapshot().engagementId).toBeUndefined()
  })
})
