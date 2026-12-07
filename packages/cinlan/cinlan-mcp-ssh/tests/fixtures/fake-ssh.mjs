/**
 * A stand-in for ssh: it classifies its destination by name, prints a scripted stderr, exits with a scripted code, and
 * records accepted host keys into the UserKnownHostsFile it is given. Scripts live next to this file as
 * `state/<name>.stderr` and `state/<name>.code`; the name is the HostKeyAlias when one is given, else the host part
 * of the destination. The fingerprint offered for a name is `SHA256:` followed by the name padded to 43 characters.
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
// The destination is the first argument that is neither an option flag, an option's value, nor the remote command.
let destination = args[args.length - 1]
for (let index = 0; index < args.length; index += 1) {
  const arg = args[index]
  if (arg === '--') { destination = args[index - 1] ?? destination; break }
  if (arg === '-o' || arg === '-p') { index += 1; continue }
  if (arg.startsWith('-')) continue
  destination = arg
  break
}
const option = (name) => args.find(arg => arg.startsWith(name + '='))?.slice(name.length + 1)
const name = option('HostKeyAlias') ?? destination.replace(/^[^@]+@/, '')
const knownHosts = option('UserKnownHostsFile')
const strict = option('StrictHostKeyChecking') ?? 'yes'
const base = join(here, 'state', name)
const code = existsSync(base + '.code') ? Number(readFileSync(base + '.code', 'utf8')) : 0
let stderr = existsSync(base + '.stderr') ? readFileSync(base + '.stderr', 'utf8') : ''
const fingerprint = 'SHA256:' + name.padEnd(43, 'x').slice(0, 43)
const recorded = knownHosts !== undefined && existsSync(knownHosts)
  && readFileSync(knownHosts, 'utf8').split('\n').some(line => line.startsWith(name + ' '))
let exitCode = code
if (recorded) stderr = 'debug1: Server host key: ssh-ed25519 ' + fingerprint + '\n' + stderr.replace('@HOSTKEY@', '')
else if (stderr.includes('@HOSTKEY@')) {
  stderr = stderr.replace('@HOSTKEY@', 'debug1: Server host key: ssh-ed25519 ' + fingerprint + '\n')
  if (strict === 'accept-new' && knownHosts !== undefined && code === 0) {
    appendFileSync(knownHosts, name + ' ssh-ed25519 AAAAFakeKeyFor' + name + '\n')
    stderr = 'Warning: Permanently added ' + name + ' (ED25519) to the list of known hosts.\n' + stderr
  } else if (strict === 'yes' && knownHosts !== undefined && code === 0) {
    // A pinned host whose key is not yet recorded refuses the connection, as OpenSSH does.
    stderr += 'Host key verification failed.\n'
    exitCode = 255
  }
}
process.stderr.write(stderr)
process.exitCode = exitCode
