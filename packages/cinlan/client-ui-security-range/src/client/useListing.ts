/**
 * The one read a panel surface performs: a value fetched on mount and on every
 * refresh generation, guarded so an answer from a superseded read never
 * replaces a newer one. A bounded listing is one value whose fields are the
 * page's items and whether the ledger holds more.
 */

import { useEffect, useRef, useState } from 'react'

/** Load phase of one read. */
export type ReadPhase = 'loading' | 'ready' | 'error'

/** The value as the surface currently holds it. */
export interface ReadState<T> {
  readonly phase: ReadPhase
  /** The last settled value; absent before the first answer and after a failed read. */
  readonly value?: T
  readonly error?: string
}

/** The listing as the surface currently holds it. */
export interface Listing<T> {
  readonly phase: ReadPhase
  readonly items: readonly T[]
  /** Whether the ledger holds more rows than this page carries. */
  readonly more: boolean
  readonly error?: string
}

/** What one listing read answers. */
export interface ListingAnswer<T> {
  readonly items: readonly T[]
  readonly more: boolean
}

/**
 * Read one value and keep it in component state.
 * @param load - the read; it must be stable across renders except when the entity or filter it reads changes.
 * @param refreshToken - the owner's refresh generation; a new value reads again.
 * @returns the value as currently held.
 */
export function useRead<T>(load: () => Promise<T>, refreshToken: number): ReadState<T> {
  const [state, setState] = useState<ReadState<T>>({ phase: 'loading' })
  // One generation per started read; an answer from a superseded read never replaces the newer one.
  const generation = useRef(0)

  useEffect(() => {
    const started = ++generation.current
    setState(previous => ({ phase: 'loading', ...previous.value === undefined ? {} : { value: previous.value } }))
    void load().then(
      (value) => {
        if (generation.current === started) setState({ phase: 'ready', value })
      },
      (error: unknown) => {
        if (generation.current === started) {
          setState({ phase: 'error', error: error instanceof Error ? error.message : String(error) })
        }
      },
    )
    return () => { generation.current++ }
  }, [load, refreshToken])

  return state
}

/**
 * Read one bounded listing and keep it in component state.
 * @param load - the read; it must be stable across renders except when the entity or filter it reads changes.
 * @param refreshToken - the owner's refresh generation; a new value reads again.
 * @returns the listing as currently held.
 */
export function useListing<T>(load: () => Promise<ListingAnswer<T>>, refreshToken: number): Listing<T> {
  const state = useRead(load, refreshToken)
  return {
    phase: state.phase,
    items: state.value?.items ?? [],
    more: state.value?.more ?? false,
    ...state.error === undefined ? {} : { error: state.error },
  }
}
