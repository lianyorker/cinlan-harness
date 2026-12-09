/**
 * The managed persistent terminal channel: one provider terminal handle plus
 * the ownership the service keeps over it — one id, output fan-out, an
 * idempotent close that awaits the quiescence of the whole process range, and
 * the release of the backend's concurrency slot.
 * @module @cinlan/clh-cinlan-security-backend/src/terminal
 */

import { StringDecoder } from 'node:string_decoder'
import type { SubprocessTerminalHandle } from '@cinlan/clh-subprocess'
import type { SecurityTerminalHandle, TerminalCloseReason, TerminalOutcome } from './types.ts'

/** What one channel needs from its owner. */
export interface TerminalChannelOptions {
  /** Identity of the channel within the service. */
  readonly id: string
  /** Id of the backend the channel runs on. */
  readonly backendId: string
  /** Caller cancellation; aborting closes the channel. */
  readonly signal: AbortSignal
  /** Wall-clock lifetime in milliseconds; absent keeps the channel open until it is closed. */
  readonly timeoutMs?: number
  /** Gives back the backend's concurrency slot and forgets the channel; called exactly once. */
  readonly release: () => void
}

/** One persistent terminal channel the service owns. */
export class TerminalChannel implements SecurityTerminalHandle {
  readonly id: string
  readonly backendId: string
  readonly pid: number
  readonly done: Promise<TerminalOutcome>

  private readonly decoder = new StringDecoder('utf8')
  private readonly listeners = new Set<(chunk: string) => void>()
  private readonly abort: () => void
  private readonly timer: NodeJS.Timeout | undefined
  private closing: Promise<void> | undefined
  private reason: TerminalCloseReason = 'exited'

  /**
   * @param terminal - the provider terminal this channel owns.
   * @param options - identity, cancellation, lifetime, and the slot release.
   */
  constructor(private readonly terminal: SubprocessTerminalHandle, private readonly options: TerminalChannelOptions) {
    this.id = options.id
    this.backendId = options.backendId
    this.pid = terminal.pid
    terminal.output.on('error', () => { /* the terminal outcome carries the failure */ })
    terminal.output.on('data', (chunk: Buffer | string) => {
      const text = this.decoder.write(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
      if (text.length === 0) return
      for (const listener of [...this.listeners]) listener(text)
    })
    this.done = terminal.done.then(outcome => ({
      exitCode: outcome.exitCode, signal: outcome.signal, reason: this.reason,
    }))
    // A provider failure is reported through `done`; nothing else awaits it here.
    void this.done.catch(() => {})
    this.abort = () => { void this.close('cancelled').catch(() => {}) }
    options.signal.addEventListener('abort', this.abort, { once: true })
    if (options.timeoutMs !== undefined) {
      this.timer = setTimeout(() => { void this.close('timeout').catch(() => {}) }, options.timeoutMs)
      this.timer.unref()
    }
  }

  /**
   * Write text to the terminal input.
   * @param data - text to deliver without implicit newline conversion.
   * @returns after the provider accepted the bytes.
   */
  write(data: string): Promise<void> {
    return this.terminal.write(data)
  }

  /**
   * Subscribe to terminal output.
   * @param listener - receives every output chunk as UTF-8 text, in delivery order.
   * @returns the unsubscribe function.
   */
  onData(listener: (chunk: string) => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /**
   * Change the terminal dimensions.
   * @param cols - positive terminal column count.
   * @param rows - positive terminal row count.
   * @returns after the provider accepted the dimensions.
   */
  resize(cols: number, rows: number): Promise<void> {
    return this.terminal.resize(cols, rows)
  }

  /**
   * Close the channel and await the quiescence of its whole process range.
   * @param reason - what ended the channel; the first close decides.
   * @returns after no process of the channel's range remains; repeated calls await the same close.
   */
  close(reason: TerminalCloseReason = 'closed'): Promise<void> {
    if (this.reason === 'exited') this.reason = reason
    if (this.closing !== undefined) return this.closing
    const closing = (async () => {
      if (this.timer !== undefined) clearTimeout(this.timer)
      this.options.signal.removeEventListener('abort', this.abort)
      try {
        await this.terminal.terminate()
      } finally {
        this.listeners.clear()
        this.options.release()
      }
    })()
    // The abort and lifetime paths close without an awaiting caller.
    void closing.catch(() => {})
    this.closing = closing
    return closing
  }
}
