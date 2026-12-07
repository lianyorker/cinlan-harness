/**
 * Reader for OpenSSH client configuration files. It lists the concrete `Host` aliases a user configuration
 * declares, with each alias's resolved `HostName`, `User`, `Port`, and `ProxyJump`, and the directories whose
 * entries can change that list. It reads files only: it evaluates no `Match exec` and contacts no destination.
 *
 * @module @cinlan/clh-ssh-config
 */

export { discoverSshHosts, hostPatternMatches } from './discover.ts'
export type { SshConfigDiscoveryOptions, SshHost, SshHostOptions } from './discover.ts'
