/**
 * The managed dynamic-forward tunnel: the loopback port one tunnel binds, the
 * readiness read of that port, the command-line words a declared tool receives
 * for it, and the ownership the service keeps over one open tunnel — one id,
 * an idempotent close that awaits the quiescence of the whole process range,
 * and the release of the backend's concurrency slot.
 * @module @cinlan/clh-cinlan-security-backend/src/tunnel
 */

import { createConnection, createServer } from 'node:net'
import type { SubprocessHandle } from '@cinlan/clh-subprocess'
import type { SecurityTunnel, TunnelOutcome } from './types.ts'

/** The only address a tunnel binds: the loopback interface of this machine. */
const LOOPBACK = '127.0.0.1'

/** Milliseconds between two readiness attempts on the tunnel's port. */
const READY_POLL_MS = 50

/** Milliseconds one readiness attempt may wait for a loopback connection. */
const READY_CONNECT_MS = 1000

/** The word a declared proxy argument uses to name the tunnel's SOCKS endpoint. */
export const SOCKS_TOKEN = '{socks}'

/**
 * The SOCKS endpoint one tunnel offers on this machine.
 * @param localPort - the port the tunnel's ssh client listens on.
 * @returns the endpoint, whose `socks5h` scheme resolves the target name on the final host.
 */
export function tunnelSocksUrl(localPort: number): string {
  return 'socks5h://' + LOOPBACK + ':' + String(localPort)
}

/**
 * Append one tool's declared proxy arguments to a command line.
 *
 * Every declared word stays one argument: the endpoint replaces the literal
 * word {@link SOCKS_TOKEN} inside it and nothing else is interpreted, so a word
 * that holds a space, a quote, or a shell metacharacter reaches the program as
 * the single word the declaration wrote.
 * @param argv - the command the caller asked for.
 * @param proxyArgs - the words the tool's declaration states.
 * @param socks - the endpoint that replaces {@link SOCKS_TOKEN}.
 * @returns the command line with the declared words appended.
 */
export function withProxyArgs(
  argv: readonly string[], proxyArgs: readonly string[], socks: string,
): string[] {
  return [...argv, ...proxyArgs.map(word => word.replaceAll(SOCKS_TOKEN, socks))]
}

/**
 * Ask the operating system for a loopback port nothing listens on.
 *
 * The port is free when this call releases it, not reserved: another process
 * may take it before the tunnel's ssh client binds it. A tunnel whose client
 * cannot bind exits at once, and the caller fails with
 * `SECURITY_BACKEND_TUNNEL_FAILED` rather than reporting a port it does not own.
 * @returns the port that was free.
 * @throws {Error} when no loopback port could be read.
 */
export function freeLoopbackPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen({ host: LOOPBACK, port: 0 }, () => {
      const address = server.address()
      const port = typeof address === 'object' && address !== null ? address.port : 0
      server.close(() => {
        if (port === 0) reject(new Error('the operating system named no loopback port'))
        else resolve(port)
      })
    })
  })
}

/**
 * Whether one loopback port accepts a connection right now.
 * @param port - the port to connect to on the loopback interface.
 * @returns true when the connection was accepted.
 */
function accepts(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = createConnection({ host: LOOPBACK, port })
    const settle = (accepted: boolean): void => {
      socket.destroy()
      resolve(accepted)
    }
    socket.setTimeout(READY_CONNECT_MS, () => { settle(false) })
    socket.once('connect', () => { settle(true) })
    socket.once('error', () => { settle(false) })
  })
}

/**
 * Poll one loopback port until it accepts a connection or the deadline fires.
 * @param port - the port the tunnel's client is expected to listen on.
 * @param deadline - fires when the budget ends or the client is gone.
 * @returns true once the port accepted a connection, false when the deadline fired first.
 */
export async function waitForLoopbackPort(port: number, deadline: AbortSignal): Promise<boolean> {
  while (!deadline.aborted) {
    if (await accepts(port)) return true
    await new Promise((resolve) => { setTimeout(resolve, READY_POLL_MS) })
  }
  return false
}

/** What one tunnel needs from its owner. */
export interface TunnelChannelOptions {
  /** Identity of the tunnel within the service. */
  readonly id: string
  /** Id of the backend whose final host the tunnel reaches. */
  readonly backendId: string
  /** Loopback port the tunnel's client listens on. */
  readonly localPort: number
  /** Caller cancellation; aborting closes the tunnel. */
  readonly signal: AbortSignal
  /** Gives back the backend's concurrency slot and forgets the tunnel; called exactly once. */
  readonly release: () => void
}

/** One dynamic-forward tunnel the service owns. */
export class TunnelChannel implements SecurityTunnel {
  readonly id: string
  readonly backendId: string
  readonly localPort: number
  readonly done: Promise<TunnelOutcome>

  private readonly abort: () => void
  private closing: Promise<void> | undefined
  private reason: 'exited' | 'closed' = 'exited'

  /**
   * @param handle - the provider process this tunnel owns.
   * @param options - identity, port, cancellation, and the slot release.
   */
  constructor(private readonly handle: SubprocessHandle, private readonly options: TunnelChannelOptions) {
    this.id = options.id
    this.backendId = options.backendId
    this.localPort = options.localPort
    this.done = handle.done.then(outcome => ({
      exitCode: outcome.exitCode, signal: outcome.signal, reason: this.reason,
    }))
    // A provider failure is reported through `done`; nothing else awaits it here.
    void this.done.catch(() => {})
    this.abort = () => { void this.close().catch(() => {}) }
    options.signal.addEventListener('abort', this.abort, { once: true })
  }

  /**
   * Close the tunnel and await the quiescence of its whole process range.
   * @returns after no process of the tunnel's range remains; repeated calls await the same close.
   */
  close(): Promise<void> {
    if (this.closing !== undefined) return this.closing
    this.reason = 'closed'
    const closing = (async () => {
      this.options.signal.removeEventListener('abort', this.abort)
      try {
        this.handle.terminate()
        await this.handle.waitForExit()
      } finally {
        this.options.release()
      }
    })()
    // The abort path closes without an awaiting caller.
    void closing.catch(() => {})
    this.closing = closing
    return closing
  }
}
