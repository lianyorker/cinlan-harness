/**
 * The proxy pool a backend may declare: how one declaration is validated at
 * load and how one command line is wrapped so the command leaves through the
 * pool entry a request names.
 *
 * A pool entry is a SOCKS endpoint that already listens on the backend, and the
 * wrapper is the program that makes a command use it — the deployment's
 * `proxychains4` or an equivalent. Nothing here interprets a shell: the
 * wrapper's words and the command's own words stay one word each, the endpoint
 * replaces the literal word {@link ENTRY_TOKEN} inside a wrapper argument, and
 * {@link CONF_TOKEN} expands to the path template the pool declares for the
 * configuration that already exists on the backend. Nothing is written there.
 * @module @cinlan/clh-cinlan-security-backend/src/proxy
 */

import type { GrantAction } from '@cinlan/clh-cinlan-security-scope'
import { SecurityBackendError } from './errors.ts'
import type { ProxyEntry, ProxyPool } from './types.ts'

/** The word a wrapper argument uses to name the selected entry's endpoint. */
export const ENTRY_TOKEN = '{entry}'

/** The word a path template uses to name the selected entry's id. */
export const ENTRY_ID_TOKEN = '{entryId}'

/** The word a wrapper argument uses to name the configuration path of the selected entry. */
export const CONF_TOKEN = '{conf}'

/** The four action classes a stage mapping may name. */
const ACTIONS: readonly GrantAction[] = ['recon', 'scan', 'exploit', 'lateral']

/** One entry id: a non-empty word of letters, digits, dots, underscores, and hyphens. */
const ENTRY_ID = /^[A-Za-z0-9._-]+$/

/** One pool endpoint: a loopback IPv4 address and a port, which is the only form a backend's own pool offers. */
const ENDPOINT = /^(127(?:\.[0-9]{1,3}){3}):([0-9]{1,5})$/

/**
 * Wrapper programs that would set a proxy environment variable or interpret a
 * command line themselves. An environment-variable proxy resolves the target
 * name on the machine that runs the command and is refused by the isolation
 * rule this package enforces, so a pool may not be wrapped with one.
 */
const ENV_PROXY_WRAPPERS: ReadonlySet<string> = new Set([
  'env', 'sh', 'bash', 'dash', 'ksh', 'zsh', 'csh', 'tcsh',
  'cmd', 'cmd.exe', 'powershell', 'powershell.exe', 'pwsh', 'pwsh.exe',
])

/**
 * Whether one endpoint is a loopback address and port on the backend.
 * @param endpoint - the declared endpoint.
 * @returns true for a loopback IPv4 address with a port between 1 and 65535.
 */
export function isPoolEndpoint(endpoint: string): boolean {
  const match = ENDPOINT.exec(endpoint)
  if (match === null) return false
  const octets = (match[1] ?? '').split('.')
  if (octets.some(octet => Number(octet) > 255)) return false
  const port = Number(match[2])
  return port >= 1 && port <= 65535
}

/** The program name of one wrapper, without a directory and in lower case. */
function wrapperName(program: string): string {
  const separator = Math.max(program.lastIndexOf('/'), program.lastIndexOf('\\'))
  return program.slice(separator + 1).toLowerCase()
}

/**
 * Why one declared pool cannot be registered, or undefined when it can.
 *
 * A pool that names the same entry for two stages is refused: a stage never
 * reuses another stage's egress. The runtime record of which entry an
 * engagement already used belongs to the ledger milestone; this is the static
 * half of that rule.
 * @param backendId - the declared id, named in the reason.
 * @param pool - the declared pool.
 * @returns the reason, or undefined.
 */
export function proxyDeclarationError(backendId: string, pool: ProxyPool): string | undefined {
  if (pool.entries.length === 0) return `backend "${backendId}" declares a proxy pool without an entry`
  const ids = new Set<string>()
  for (const entry of pool.entries) {
    if (!ENTRY_ID.test(entry.id)) {
      return `backend "${backendId}" declares proxy entry ${JSON.stringify(entry.id)}, whose id is not a non-empty word of letters, digits, dots, underscores, and hyphens`
    }
    if (ids.has(entry.id)) return `backend "${backendId}" declares proxy entry "${entry.id}" twice`
    ids.add(entry.id)
    if (!isPoolEndpoint(entry.endpoint)) {
      return `backend "${backendId}" declares proxy entry "${entry.id}" with endpoint ${JSON.stringify(entry.endpoint)}, which is not a loopback address and port on the backend such as 127.0.0.1:1080`
    }
    if (entry.label !== undefined && entry.label.length === 0) {
      return `backend "${backendId}" declares proxy entry "${entry.id}" with an empty label`
    }
  }
  const wrapper = pool.wrapper
  if (wrapper.program.length === 0) return `backend "${backendId}" declares a proxy wrapper without a program`
  if (wrapper.args.some(word => word.length === 0)) {
    return `backend "${backendId}" declares an empty word in its proxy wrapper arguments`
  }
  if (ENV_PROXY_WRAPPERS.has(wrapperName(wrapper.program))) {
    return `backend "${backendId}" declares proxy wrapper ${JSON.stringify(wrapper.program)}, which sets environment variables or interprets a command line; a pool entry is reached with a SOCKS wrapper such as proxychains4`
  }
  const confPath = pool.confPath
  if (confPath !== undefined && confPath.length === 0) {
    return `backend "${backendId}" declares an empty proxy configuration path template`
  }
  if (wrapper.args.some(word => word.includes(CONF_TOKEN)) && confPath === undefined) {
    return `backend "${backendId}" declares the ${CONF_TOKEN} placeholder in its proxy wrapper arguments without a "confPath" template; this service writes no file on a backend, so name the configuration the backend already holds`
  }
  const stages = pool.stageEntries
  if (stages === undefined) return undefined
  const owner = new Map<string, GrantAction>()
  for (const [key, id] of Object.entries(stages)) {
    const action = ACTIONS.find(candidate => candidate === key)
    if (action === undefined) {
      return `backend "${backendId}" maps stage ${JSON.stringify(key)}, which is not one of ${ACTIONS.join(', ')}`
    }
    if (!ids.has(id)) {
      return `backend "${backendId}" maps the ${action} stage to proxy entry "${id}", which its pool does not declare`
    }
    const other = owner.get(id)
    if (other !== undefined) {
      return `backend "${backendId}" maps both the ${other} and the ${action} stage to proxy entry "${id}"; a stage never reuses another stage's egress`
    }
    owner.set(id, action)
  }
  return undefined
}

/**
 * The entry of one pool a request names.
 * @param pool - the backend's declared pool.
 * @param entryId - the id the request names.
 * @returns the entry, or undefined when the pool declares no such id.
 */
export function findProxyEntry(pool: ProxyPool, entryId: string): ProxyEntry | undefined {
  return pool.entries.find(entry => entry.id === entryId)
}

/**
 * The path of the configuration one entry uses, with its template words replaced.
 * @param template - the declared path template, which may hold {@link ENTRY_TOKEN} and {@link ENTRY_ID_TOKEN}.
 * @param entry - the selected pool entry.
 * @returns the path, with no shell interpretation.
 */
function entryConfPath(template: string, entry: ProxyEntry): string {
  return template.replaceAll(ENTRY_ID_TOKEN, entry.id).replaceAll(ENTRY_TOKEN, entry.endpoint)
}

/**
 * The command line that leaves through one pool entry.
 *
 * Every word stays one word: the endpoint replaces the literal word
 * {@link ENTRY_TOKEN} inside a wrapper argument, {@link CONF_TOKEN} expands to
 * the entry's declared configuration path, no shell reads the result, and the
 * command's own words follow unchanged. Nothing is written on the backend.
 * @param pool - the declared pool, whose wrapper and configuration path template the command is wrapped with.
 * @param entry - the selected pool entry.
 * @param argv - the command the caller asked for.
 * @returns the wrapper program, its arguments with the entry's words substituted, and the command.
 * @throws {SecurityBackendError} `SECURITY_BACKEND_INVALID` when a wrapper argument names {@link CONF_TOKEN} and
 * the pool declares no configuration path template.
 */
export function wrapArgv(pool: ProxyPool, entry: ProxyEntry, argv: readonly string[]): string[] {
  const template = pool.confPath
  if (template === undefined && pool.wrapper.args.some(word => word.includes(CONF_TOKEN))) {
    throw new SecurityBackendError(
      `cinlan-security-backend: the proxy pool of backend "${entry.id}" names ${CONF_TOKEN} without a "confPath" template. Nothing ran.`,
      'SECURITY_BACKEND_INVALID',
    )
  }
  const conf = template === undefined ? '' : entryConfPath(template, entry)
  return [
    pool.wrapper.program,
    ...pool.wrapper.args.map(word => word.replaceAll(CONF_TOKEN, conf).replaceAll(ENTRY_TOKEN, entry.endpoint)),
    ...argv,
  ]
}
