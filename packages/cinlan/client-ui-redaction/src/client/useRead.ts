/**
 * The one read a redaction surface performs: a value fetched on mount and on
 * every refresh generation, guarded so an answer from a superseded read never
 * replaces a newer one.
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

/**
 * The message one failed call carries.
 * @param error - the value a call rejected with.
 * @returns the message, or the value's text when it is not an Error.
 */
export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Read one value and keep it in component state.
 * @param load - the read; it must be stable across renders except when the entity it reads changes.
 * @param refreshToken - the refresh generation; a new value reads again.
 * @returns the value as currently held.
 */
export function useRead<T>(load: () => Promise<T>, refreshToken: number | string): ReadState<T> {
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
        if (generation.current === started) setState({ phase: 'error', error: messageOf(error) })
      },
    )
    return () => { generation.current++ }
  }, [load, refreshToken])

  return state
}
