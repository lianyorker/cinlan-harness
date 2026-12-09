/**
 * The `ssh-helper` channel: one isolated Cordis world per backend that mounts
 * the official ssh service and its filesystem, subprocess, and sandbox
 * providers against that backend's host, and the operations the service runs
 * through them.
 *
 * The world is built from the official plugin classes, so every command, file,
 * and terminal of this channel travels the official helper protocol. The world
 * is created only after the caller has walked the chain, and it is disposed
 * with the service.
 * @module @cinlan/clh-cinlan-security-backend/src/helper
 */

import { Context } from '@cinlan/cordis'
import type { Fiber } from '@cinlan/cordis'
import SshConnection from '@cinlan/clh-ssh'
import SshSubprocessRuntime from '@cinlan/clh-subprocess-ssh'
import SshFileSystem from '@cinlan/clh-fs-ssh'
import SshSandboxProvider from '@cinlan/clh-sandbox-ssh'
import SandboxPolicyService from '@cinlan/clh-sandbox-policy'
import SessionProjectionRegistry from '@cinlan/clh-session-projection'
import { MAX_BYTE_WRITE_BYTES } from '@cinlan/clh-ssh/schemas'
import { classifyRunnerFailure, matchesSignature } from '@cinlan/clh-sandbox'
import type { ConfinedArgv, SandboxExecutionPolicy } from '@cinlan/clh-sandbox'
import type { SubprocessHandle, SubprocessTerminalHandle } from '@cinlan/clh-subprocess'
import { SecurityBackendError } from './errors.ts'
import { BoundedText } from './output.ts'
import type { ResolvedSshTarget } from './ssh.ts'
import type { RunResult, SshBackendTarget, SshHelperDeclaration } from './types.ts'

/** The facts one open helper channel reports about its remote side. */
export interface HelperWorld {
  /** The official connection that owns the helper process and its forwarded streams. */
  readonly connection: SshConnection
  /** The official remote subprocess and terminal provider. */
  readonly subprocess: SshSubprocessRuntime
  /** The official remote filesystem provider. */
  readonly fileSystem: SshFileSystem
  /** The official remote sandbox provider. */
  readonly sandbox: SshSandboxProvider
  /** Absolute remote directory commands run in. */
  readonly workspace: string
  /** Confinement the declaration asks for, or undefined when commands run unconfined. */
  readonly sandboxMode: 'read-only' | 'workspace-write' | undefined
  /** Platform the helper reported. */
  readonly platform: 'linux' | 'darwin'
  /** Node version the helper reported. */
  readonly nodeVersion: string
  /** Tear the world down: the helper's remote ranges first, then the ssh master. */
  dispose(): Promise<void>
}

/** Everything one helper world is built from. */
export interface HelperWorldOptions {
  /** The word the official connection passes to the ssh client. */
  readonly host: string
  /** The declared helper facts. */
  readonly declaration: SshHelperDeclaration
  /** Deadline of one helper request, in milliseconds. */
  readonly requestTimeoutMs: number
}

/** Bounds of one command run through the helper channel. */
export interface HelperRunOptions {
  /** Milliseconds the remote provider may spend terminating the command. */
  readonly graceMs: number
  /** Bytes retained per output stream. */
  readonly maxOutputBytes: number
  /** Cancellation and budget of the run. */
  readonly signal: AbortSignal
}

/** The failure texts the official connection raises when the helper does not match the declaration. */
const MISMATCH = /digest differs|runtime differs/i

/**
 * Why the helper channel cannot carry one declared connection, or undefined
 * when it can.
 *
 * The official connection builds its own ssh command line: it always refuses
 * an unrecorded host key, never forwards the agent, and never prompts, but it
 * states no jump chain, no identity file, no port, and no `accept-new`
 * policy. A declaration that needs one of those would run on a connection
 * other than the declared one, so it is refused instead of downgraded.
 * @param target - the declared connection facts.
 * @param resolved - the same facts resolved against the OpenSSH configuration.
 * @returns the reason, or undefined when the channel can carry the connection.
 */
export function helperUnsupportedReason(target: SshBackendTarget, resolved: ResolvedSshTarget): string | undefined {
  if (resolved.chain !== 'direct') {
    return 'the helper channel reaches one host directly and cannot carry a jump chain, so the per-hop trust of this '
      + `chain could not be kept. Use an "ssh-exec" backend for ${JSON.stringify(target.target)}, or reach that host `
      + 'directly.'
  }
  if (target.hostKeyPolicy === 'accept-new') {
    return 'the helper channel always refuses an unrecorded host key and cannot record one on first use. Record the host '
      + 'key in known_hosts, or use an "ssh-exec" backend for that host.'
  }
  if (resolved.declaredIdentityFile !== undefined && resolved.declaredIdentityFile !== resolved.configuredIdentityFile) {
    return 'the helper channel passes no identity file, so it would authenticate with the key the OpenSSH configuration '
      + 'states rather than the declared one. Declare the host as an alias whose IdentityFile is that key, or use an '
      + '"ssh-exec" backend.'
  }
  if (resolved.declaredPort !== undefined && resolved.declaredPort !== resolved.configuredPort) {
    return 'the helper channel passes no port, so it would connect to the port the OpenSSH configuration states rather '
      + 'than the declared one. Declare the host as an alias whose Port is that port, or use an "ssh-exec" backend.'
  }
  return undefined
}

/**
 * Classify one failure of building or using a helper world.
 * @param error - the failure the official connection, a provider, or the mount raised.
 * @param backendId - the declared id, named in the failure.
 * @returns the structured failure of the channel.
 */
function helperFailure(error: unknown, backendId: string): SecurityBackendError {
  const detail = error instanceof Error ? error.message : String(error)
  const ways = 'Three ways forward: (1) run the command on an "ssh-exec" backend instead; (2) ask the user to install '
    + 'the matching helper on that host and declare its path and digest; (3) use an equivalent declared tool on a '
    + 'backend that has it.'
  if (MISMATCH.test(detail)) {
    return new SecurityBackendError(
      `backend "${backendId}" refused the helper on its host: ${detail}. Nothing ran. ${ways}`,
      'SECURITY_BACKEND_HELPER_MISMATCH',
      { cause: error },
    )
  }
  return new SecurityBackendError(
    `backend "${backendId}" has no usable helper on its host: ${detail}. Nothing ran. ${ways}`,
    'SECURITY_BACKEND_HELPER_UNAVAILABLE',
    { cause: error },
  )
}

/**
 * Build one helper world and wait until the official connection has verified
 * the remote helper's identity and digest.
 * @param options - the host word, the declared helper facts, and the request deadline.
 * @returns the open world.
 * @throws {SecurityBackendError} `SECURITY_BACKEND_HELPER_MISMATCH` when the helper's digest or launch kind differs
 * from the declaration, and `SECURITY_BACKEND_HELPER_UNAVAILABLE` when no helper answered.
 */
export async function createHelperWorld(options: HelperWorldOptions): Promise<HelperWorld> {
  const { declaration } = options
  const ctx = new Context()
  const fibers: Fiber[] = []
  const dispose = async (): Promise<void> => {
    const failures: unknown[] = []
    for (const fiber of fibers.reverse()) {
      try {
        await fiber.dispose()
      } catch (error) {
        failures.push(error)
      }
    }
    if (failures.length > 0) throw new AggregateError(failures, 'the helper world could not be disposed cleanly')
  }
  try {
    fibers.push(await ctx.plugin(SessionProjectionRegistry))
    fibers.push(await ctx.plugin(SandboxPolicyService, {
      mode: declaration.sandbox?.mode ?? 'workspace-write',
      workspaceRoot: declaration.workspace,
    }))
    const connection = ctx.plugin(SshConnection, {
      host: options.host,
      helper: declaration.path,
      helperHash: declaration.helperHash,
      launch: declaration.launch,
      workspace: declaration.workspace,
      requestTimeoutMs: options.requestTimeoutMs,
    })
    fibers.push(await connection)
    const ssh = ctx.get('ssh')
    if (ssh === undefined) throw new Error('the official ssh service did not load')
    const hello = await ssh.ready
    fibers.push(await ctx.plugin(SshSubprocessRuntime))
    fibers.push(await ctx.plugin(SshFileSystem))
    fibers.push(await ctx.plugin(SshSandboxProvider))
    const subprocess = ctx.get('subprocess')
    const fileSystem = ctx.get('fs')
    const sandbox = ctx.get('sandbox')
    if (subprocess === undefined || fileSystem === undefined || sandbox === undefined) {
      throw new Error('the official ssh providers did not load')
    }
    return {
      connection: ssh,
      subprocess: subprocess as SshSubprocessRuntime,
      fileSystem: fileSystem as SshFileSystem,
      sandbox,
      workspace: declaration.workspace,
      sandboxMode: declaration.sandbox?.mode,
      platform: hello.platform,
      nodeVersion: hello.nodeVersion,
      dispose,
    }
  } catch (error) {
    // A world that never opened still owns an ssh master; release it before the failure travels.
    await dispose().catch(() => {})
    throw error
  }
}

/**
 * Wrap one command in the remote sandbox when the declaration asks for
 * confinement.
 * @param world - the open helper world.
 * @param argv - program and arguments.
 * @param signal - cancellation of the confinement request.
 * @returns the argv to spawn and the facts that classify a denial.
 * @throws {SecurityBackendError} `SECURITY_BACKEND_SANDBOX_DENIED` when the remote sandbox cannot confine the command.
 */
async function confine(
  world: HelperWorld, argv: readonly string[], signal: AbortSignal,
): Promise<{ readonly argv: readonly string[]; readonly facts?: ConfinedArgv }> {
  if (world.sandboxMode === undefined) return { argv }
  try {
    const facts = await world.sandbox.confine(argv, { mode: world.sandboxMode, workspaceRoot: world.workspace }, signal)
    return { argv: facts.argv, facts }
  } catch (error) {
    if (signal.aborted) throw error
    throw new SecurityBackendError(
      `the remote sandbox could not confine ${JSON.stringify(argv[0] ?? '')}: ${error instanceof Error ? error.message : String(error)}. `
      + 'Nothing ran. Declare the backend without a sandbox mode, or ask the user to repair the sandbox on that host.',
      'SECURITY_BACKEND_SANDBOX_DENIED',
      { cause: error },
    )
  }
}

/**
 * Run one command on the helper's host and capture its bounded output.
 * @param world - the open helper world.
 * @param argv - program and arguments; no word is shell-interpreted.
 * @param options - termination grace, per-stream byte bound, and cancellation.
 * @returns the exit code and the bounded output.
 * @throws {SecurityBackendError} `SECURITY_BACKEND_SPAWN_FAILED` when the remote provider could not run the command
 * and `SECURITY_BACKEND_SANDBOX_DENIED` when the remote sandbox denied it or its runner failed.
 */
export async function runHelperCommand(
  world: HelperWorld, argv: readonly string[], options: HelperRunOptions,
): Promise<Omit<RunResult, 'durationMs'>> {
  const program = argv[0] ?? ''
  const confined = await confine(world, argv, options.signal)
  let handle: SubprocessHandle
  try {
    handle = world.subprocess.spawn({
      argv: confined.argv,
      cwd: world.workspace,
      stdio: { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' },
      graceMs: options.graceMs,
      signal: options.signal,
    })
  } catch (error) {
    throw new SecurityBackendError(
      `cannot start ${JSON.stringify(program)} on the helper's host: ${error instanceof Error ? error.message : String(error)}`,
      'SECURITY_BACKEND_SPAWN_FAILED',
      { cause: error },
    )
  }
  const stdout = new BoundedText(options.maxOutputBytes)
  const stderr = new BoundedText(options.maxOutputBytes)
  for (const [stream, sink] of [[handle.stdout, stdout], [handle.stderr, stderr]] as const) {
    // A pipe failure is reported by the process outcome; the listener keeps the stream from throwing unhandled.
    stream?.on('error', () => { /* the outcome of the command carries the failure */ })
    stream?.on('data', (chunk: Buffer | string) => { sink.append(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)) })
  }
  let outcome
  try {
    outcome = await handle.done
  } catch (error) {
    throw new SecurityBackendError(
      `the command ${JSON.stringify(program)} could not be run to completion on the helper's host: `
      + (error instanceof Error ? error.message : String(error)),
      'SECURITY_BACKEND_SPAWN_FAILED',
      { cause: error },
    )
  }
  const out = stdout.finish()
  const err = stderr.finish()
  const facts = confined.facts
  if (facts !== undefined) {
    const runner = classifyRunnerFailure(outcome.exitCode, err.text, facts.runnerFailureRules)
    if (runner !== undefined) {
      throw new SecurityBackendError(
        `the remote sandbox runner could not start ${JSON.stringify(program)}: ${runner.detail}. Nothing ran.`,
        'SECURITY_BACKEND_SANDBOX_DENIED',
      )
    }
    if (matchesSignature(outcome.exitCode, err.text, facts.denialSignatures)) {
      throw new SecurityBackendError(
        `the remote sandbox denied ${JSON.stringify(program)}: ${err.text.trim()}. Ask the user to widen the `
        + 'declared sandbox mode, or run the command on a backend without one.',
        'SECURITY_BACKEND_SANDBOX_DENIED',
      )
    }
  }
  return { exitCode: outcome.exitCode, stdout: out.text, stderr: err.text, truncated: out.truncated || err.truncated }
}

/** The file-effect policy one file-channel call sends to the helper. */
function filePolicy(world: HelperWorld): SandboxExecutionPolicy {
  return { mode: 'workspace-write', workspaceRoot: world.workspace }
}

/**
 * Copy one local file's bytes to a path on the helper's host.
 * @param world - the open helper world.
 * @param remotePath - path on the helper's host; a relative path resolves against the declared workspace.
 * @param data - the file's bytes.
 * @param signal - cancellation of the transfer.
 * @returns after the helper published the file.
 * @throws {SecurityBackendError} `SECURITY_BACKEND_FILE_TOO_LARGE` when the helper accepts no write that large and
 * `SECURITY_BACKEND_FILE_TRANSFER_FAILED` when the remote filesystem refused the write.
 */
export async function putHelperFile(
  world: HelperWorld, remotePath: string, data: Uint8Array, signal: AbortSignal,
): Promise<void> {
  if (data.byteLength > MAX_BYTE_WRITE_BYTES) {
    throw new SecurityBackendError(
      `the file holds ${String(data.byteLength)} bytes, above the ${String(MAX_BYTE_WRITE_BYTES)} bytes one helper `
      + 'write accepts. Split it, or use an "ssh-exec" backend whose scp channel moves larger files.',
      'SECURITY_BACKEND_FILE_TOO_LARGE',
    )
  }
  try {
    const target = await world.fileSystem.resolve(remotePath, { cwd: world.workspace, signal })
    await world.fileSystem.writeBytes(target, data, undefined, signal, filePolicy(world))
  } catch (error) {
    if (error instanceof SecurityBackendError) throw error
    throw new SecurityBackendError(
      `the file transfer to ${JSON.stringify(remotePath)} did not complete: ${error instanceof Error ? error.message : String(error)}`,
      'SECURITY_BACKEND_FILE_TRANSFER_FAILED',
      { cause: error },
    )
  }
}

/**
 * Read one file's bytes from the helper's host.
 * @param world - the open helper world.
 * @param remotePath - path on the helper's host; a relative path resolves against the declared workspace.
 * @param maxBytes - largest file the call accepts.
 * @param signal - cancellation of the transfer.
 * @returns the file's bytes.
 * @throws {SecurityBackendError} `SECURITY_BACKEND_FILE_TOO_LARGE` when the remote file is above the bound and
 * `SECURITY_BACKEND_FILE_TRANSFER_FAILED` when the remote filesystem refused the read.
 */
export async function getHelperFile(
  world: HelperWorld, remotePath: string, maxBytes: number, signal: AbortSignal,
): Promise<Uint8Array> {
  try {
    const target = await world.fileSystem.resolve(remotePath, { cwd: world.workspace, signal })
    const info = await world.fileSystem.stat(target, signal)
    if (info?.size !== undefined && info.size > maxBytes) {
      throw new SecurityBackendError(
        `the remote file ${JSON.stringify(remotePath)} holds ${String(info.size)} bytes, above the ${String(maxBytes)} `
        + 'bytes one transfer may move. Split it, or raise "maxFileBytes".',
        'SECURITY_BACKEND_FILE_TOO_LARGE',
      )
    }
    return await world.fileSystem.readBytes(target, signal, maxBytes)
  } catch (error) {
    if (error instanceof SecurityBackendError) throw error
    throw new SecurityBackendError(
      `the file transfer from ${JSON.stringify(remotePath)} did not complete: ${error instanceof Error ? error.message : String(error)}`,
      'SECURITY_BACKEND_FILE_TRANSFER_FAILED',
      { cause: error },
    )
  }
}

/**
 * Open one persistent terminal on the helper's host.
 * @param world - the open helper world.
 * @param spec - argv, dimensions, terminal type, grace, and allocation cancellation.
 * @returns the official remote terminal handle.
 * @throws {SecurityBackendError} `SECURITY_BACKEND_SPAWN_FAILED` when the remote provider could not allocate the terminal.
 */
export async function openHelperTerminal(
  world: HelperWorld, spec: {
    readonly argv: readonly string[]
    readonly rows: number
    readonly cols: number
    readonly terminalType: string
    readonly graceMs: number
    readonly signal: AbortSignal
  },
): Promise<SubprocessTerminalHandle> {
  try {
    return await world.subprocess.spawnTerminal({
      argv: spec.argv,
      cwd: world.workspace,
      rows: spec.rows,
      cols: spec.cols,
      terminalType: spec.terminalType,
      graceMs: spec.graceMs,
      signal: spec.signal,
    })
  } catch (error) {
    throw new SecurityBackendError(
      `the persistent terminal on the helper's host could not be opened: ${error instanceof Error ? error.message : String(error)}`,
      'SECURITY_BACKEND_SPAWN_FAILED',
      { cause: error },
    )
  }
}

/**
 * The structured failure one helper-world failure means for a backend.
 * @param error - the failure the channel raised or the mount produced.
 * @param backendId - the declared id, named in the failure.
 * @returns the failure the service throws.
 */
export function helperError(error: unknown, backendId: string): SecurityBackendError {
  return error instanceof SecurityBackendError ? error : helperFailure(error, backendId)
}
