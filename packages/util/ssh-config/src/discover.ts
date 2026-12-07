/** Discover concrete Host aliases and their options without evaluating Match exec or opening network connections. */
import { glob, lstat, readFile, realpath, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import SSHConfig, { LineType } from 'ssh-config'
import { expandHomePath } from '@cinlan/clh-home-paths'

/** The options of one alias that a settings surface shows. */
export interface SshHostOptions {
  /** `HostName`; absent when the alias is used as the host name. */
  readonly hostName?: string
  /** `User`; absent when OpenSSH derives the user name. */
  readonly user?: string
  /** `Port`; absent when OpenSSH uses its default port. */
  readonly port?: number
  /** `ProxyJump`; absent for a direct connection. */
  readonly proxyJump?: string
  /** `IdentityFile`, as written; absent when OpenSSH uses its default identities. */
  readonly identityFile?: string
}

/** One concrete `Host` alias with the options OpenSSH would apply to it. */
export interface SshHost {
  /** The alias, as a `Host` line declares it. */
  readonly alias: string
  /** Options of every matching block; for each option the first value obtained wins, as OpenSSH applies them. */
  readonly options: SshHostOptions
}

/** Inputs and outputs of one {@link discoverSshHosts} beyond its hosts. */
export interface SshConfigDiscoveryOptions {
  /** Treat an absent `file` as declaring no aliases, as OpenSSH does for the default user configuration. */
  readonly optional: boolean
  /**
   * Receives every existing directory whose entries can change the result: the directories of the files read,
   * through the paths that reached them and their real paths, and the directories where a missing file or a new
   * Include match can appear. Directories found before a failure are added too.
   */
  readonly directories: Set<string>
}

/** The host option each directive this reader keeps sets. */
const OPTION_OF: Readonly<Record<string, keyof SshHostOptions>> = {
  hostname: 'hostName', user: 'user', port: 'port', proxyjump: 'proxyJump', identityfile: 'identityFile',
}

/** One option directive below the `Host` patterns whose blocks it belongs to. */
interface OptionRule {
  /** Pattern list of the enclosing `Host` line; `*` for the top level of a file. */
  readonly pattern: string
  readonly option: keyof SshHostOptions
  readonly words: readonly string[]
}

/** Escape one glob character for a regular expression. */
function escapeRegex(text: string): string {
  return text.replace(/[.+^${}()|[\]\\]/g, '\\$&')
}

/**
 * Whether one `Host` pattern list matches an alias the way OpenSSH matches it: case-insensitive, `*` and `?`
 * wildcards, and a matching negated pattern excludes the alias from the whole list.
 * @param pattern - the space-separated patterns of one `Host` line.
 * @param alias - the alias to test.
 * @returns true when a positive pattern matches and no negated pattern does.
 */
export function hostPatternMatches(pattern: string, alias: string): boolean {
  let matched = false
  for (const part of pattern.split(/\s+/).filter(part => part !== '')) {
    const negated = part.startsWith('!')
    const glob = (negated ? part.slice(1) : part).toLowerCase()
    const expression = new RegExp('^' + escapeRegex(glob).replace(/\*/g, '.*').replace(/\?/g, '.') + '$')
    if (expression.test(alias.toLowerCase())) {
      if (negated) return false
      matched = true
    }
  }
  return matched
}

/**
 * Read concrete aliases and their options from a user SSH configuration and its Include files.
 * @param file - configuration file, passed unchanged to OpenSSH by the caller.
 * @param options - absent-file handling and the directories to watch for changes.
 * @returns hosts in declaration order; wildcard patterns and negated names declare none.
 * @throws when a required file is missing or cannot be parsed, or when Include files form a cycle.
 */
export async function discoverSshHosts(file: string, options: SshConfigDiscoveryOptions): Promise<readonly SshHost[]> {
  const { directories } = options
  const aliases = new Set<string>()
  const rules: OptionRule[] = []
  const visited = new Set<string>()
  const active = new Set<string>()
  async function visit(path: string): Promise<void> {
    directories.add(await existingDirectory(dirname(path)))
    const canonical = await realpath(path)
    directories.add(dirname(canonical))
    if (active.has(canonical)) throw new Error(`SSH configuration Include cycle: ${canonical}`)
    if (visited.has(canonical)) return
    active.add(canonical)
    const config = parse(await readFile(canonical, 'utf8'), canonical)
    async function walk(lines: SSHConfig, inherited: string): Promise<void> {
      for (const line of lines) {
        if (line.type !== LineType.DIRECTIVE) continue
        const words = typeof line.value === 'string' ? [line.value] : line.value.map(value => value.val)
        const directive = line.param.toLowerCase()
        if (directive === 'host') {
          for (const host of words) {
            if (host !== '' && !/[!*?\[\]]/.test(host)) aliases.add(host)
          }
        }
        if (directive === 'include' && inherited === '*') {
          for (const word of words) {
            const expanded = expandHomePath(word)
            const pattern = isAbsolute(expanded) ? expanded : resolve(homedir(), '.ssh', expanded)
            await addPatternDirectories(pattern, directories)
            const matches: string[] = []
            for await (const included of glob(pattern)) matches.push(included)
            for (const included of matches.sort()) await visit(included)
          }
        }
        const option = OPTION_OF[directive]
        if (option !== undefined && words.length > 0) rules.push({ pattern: inherited, option, words })
        // Conditional Includes may define aliases that do not activate their containing block.
        if ('config' in line) await walk(line.config, directive === 'host' ? words.join(' ') : inherited)
      }
    }
    await walk(config, '*')
    active.delete(canonical)
    visited.add(canonical)
  }
  if (options.optional && !await present(file)) {
    directories.add(await existingDirectory(dirname(file)))
    return []
  }
  await visit(file)
  return [...aliases].map(alias => ({ alias, options: optionsOf(alias, rules) }))
}

/** Resolve one alias's options: every rule whose patterns match it, in declaration order, each option set once. */
function optionsOf(alias: string, rules: readonly OptionRule[]): SshHostOptions {
  let options: SshHostOptions = {}
  for (const { pattern, option, words } of rules) {
    if (options[option] !== undefined || !hostPatternMatches(pattern, alias)) continue
    options = withOption(options, option, words.join(' '))
  }
  return options
}

/** One option set to its value; a port is a number and every other option a string. */
function withOption(options: SshHostOptions, option: keyof SshHostOptions, value: string): SshHostOptions {
  switch (option) {
    case 'hostName': return { ...options, hostName: value }
    case 'user': return { ...options, user: value }
    case 'port': return { ...options, port: Number(value) }
    case 'proxyJump': return { ...options, proxyJump: value }
    case 'identityFile': return { ...options, identityFile: value }
  }
}

/** Parse one configuration file, naming it in the failure. */
function parse(text: string, file: string): SSHConfig {
  try {
    return SSHConfig.parse(text)
  } catch (error) {
    throw new Error(`Cannot parse SSH configuration ${file}: ${(error as Error).message}`, { cause: error })
  }
}

/** Add the directories whose entries decide which files `pattern` matches, including wildcard directory segments. */
async function addPatternDirectories(pattern: string, directories: Set<string>): Promise<void> {
  const parent = dirname(pattern)
  if (!/[*?[{]/.test(parent)) {
    directories.add(await existingDirectory(parent))
    return
  }
  for await (const entry of glob(parent, { withFileTypes: true })) {
    if (entry.isDirectory()) directories.add(join(entry.parentPath, entry.name))
  }
  await addPatternDirectories(parent, directories)
}

/**
 * The nearest existing directory at or above `path`; a missing or non-directory entry defers to its parent. A file
 * system root that does not exist either, such as the root of an absent drive, is returned as it is.
 */
async function existingDirectory(path: string): Promise<string> {
  for (let current = path; ; current = dirname(current)) {
    try {
      if ((await stat(current)).isDirectory()) return current
    } catch (error) {
      if (!missing(error)) throw error
    }
    if (dirname(current) === current) return current
  }
}

/** Whether `file` exists; a missing path reads as absent and every other failure propagates. */
async function present(file: string): Promise<boolean> {
  try {
    await lstat(file)
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

/** Whether a file-system failure names a missing path. */
function missing(error: unknown): boolean {
  const { code } = error as NodeJS.ErrnoException
  return code === 'ENOENT' || code === 'ENOTDIR'
}
