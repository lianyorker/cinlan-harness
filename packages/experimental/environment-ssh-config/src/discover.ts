/** Discover concrete Host aliases; the reader lives in `@cinlan/clh-ssh-config`, which other packages share. */
import { discoverSshHosts } from '@cinlan/clh-ssh-config'
import type { SshConfigDiscoveryOptions } from '@cinlan/clh-ssh-config'

export type { SshConfigDiscoveryOptions as DiscoveryOptions } from '@cinlan/clh-ssh-config'

/**
 * Read concrete aliases from a user SSH configuration and its Include files.
 * @param file - configuration file, passed unchanged to OpenSSH by the provider.
 * @param options - absent-file handling and the directories to watch for changes.
 * @returns distinct non-pattern Host aliases in declaration order.
 */
export async function discoverHosts(file: string, options: SshConfigDiscoveryOptions): Promise<readonly string[]> {
  return (await discoverSshHosts(file, options)).map(host => host.alias)
}
