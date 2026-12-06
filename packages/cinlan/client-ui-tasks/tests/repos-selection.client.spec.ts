// @vitest-environment jsdom
/**
 * Panel-selection persistence behavior: validated reads survive storage
 * noise, writes round-trip, and duplicates collapse on read.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { readSelection, writeSelection } from '../src/client/repos-selection.ts'

const KEY = 'clh.tasks.selection.v1'

afterEach(() => {
  localStorage.clear()
})

describe('selection persistence', () => {
  it('round-trips a written selection', () => {
    writeSelection({ provider: 'gitee', repos: ['owner/one', 'owner/two'] })
    expect(readSelection()).toEqual({ provider: 'gitee', repos: ['owner/one', 'owner/two'] })
  })

  it('returns undefined without a saved selection', () => {
    expect(readSelection()).toBeUndefined()
  })

  it('rejects malformed storage instead of throwing', () => {
    localStorage.setItem(KEY, 'not json')
    expect(readSelection()).toBeUndefined()
    localStorage.setItem(KEY, '42')
    expect(readSelection()).toBeUndefined()
  })

  it('drops non-string entries, duplicates, and unknown providers', () => {
    localStorage.setItem(KEY, JSON.stringify({ provider: 'gitlab', repos: ['a/b', 'a/b', 7, null] }))
    expect(readSelection()).toEqual({ provider: 'gitlab', repos: ['a/b'] })
    localStorage.setItem(KEY, JSON.stringify({ provider: 'gitea', repos: ['a/b'] }))
    expect(readSelection()).toBeUndefined()
  })
})
