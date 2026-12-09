// Stand-in for the ssh client: it answers a probe, an execution, or a configuration read from the destination it is
// given and records every invocation, so a test can assert both the verdict and the command line without a reachable
// host.
//
// FAKE_SSH_MODE=exec makes the stand-in behave like a remote host: it unquotes the remote words the way the remote
// login shell would, rewrites an endpoint to FAKE_SSH_EGRESS_URL so the "remote" answers with its own network
// identity, and runs the command on this machine, passing its exit code and output through. A command whose words
// contain FAKE_SSH_HANG never answers, which is how a test proves that an unreadable probe fails closed.
//
// A command whose first word is "ssh" is a nested chain: the stand-in plays the jump host and starts a second
// stand-in with the words its login shell recovered, so a test can read the argv the inner ssh received.
// FAKE_SSH_NESTED_SHELL=non-posix makes that login shell refuse the quoting instead.
//
// \`ssh -G <spec>\` prints the effective configuration of a host without connecting; FAKE_SSH_G_FORWARD_AGENT,
// FAKE_SSH_G_STRICT, and FAKE_SSH_G_FAIL decide what it answers.
import { appendFileSync } from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createServer } from 'node:net'
import { unquote } from './remote-shell.mjs'

const args = process.argv.slice(2)
const separator = args.indexOf('--')
const destination = separator >= 0 ? args[separator + 1] : ''
const command = separator >= 0 ? args.slice(separator + 2) : []
const probe = args.includes('-v')
const log = process.env.FAKE_SSH_LOG
// An inner client records the argv the jump host's ssh received, program included.
if (log !== undefined) appendFileSync(log, JSON.stringify(process.env.FAKE_SSH_INNER === '1' ? ['ssh', ...args] : args) + '\n')

const configuration = args.indexOf('-G')
if (configuration >= 0) {
  if (process.env.FAKE_SSH_G_FAIL === '1') {
    process.stderr.write('ssh: Could not resolve hostname ' + (args[configuration + 1] ?? '') + '\n')
    process.exit(255)
  }
  process.stdout.write('user tester\n')
  process.stdout.write('hostname ' + (args[configuration + 1] ?? '') + '\n')
  process.stdout.write('stricthostkeychecking ' + (process.env.FAKE_SSH_G_STRICT ?? 'ask') + '\n')
  process.stdout.write('forwardagent ' + (process.env.FAKE_SSH_G_FORWARD_AGENT ?? 'no') + '\n')
  process.exit(0)
}

/** The fingerprint this stand-in offers for one host, so a pin can name the right hop. */
function fingerprint(host) {
  return createHash('sha256').update(host).digest('base64').slice(0, 43)
}

const key = 'debug1: Server host key: ssh-ed25519 SHA256:' + fingerprint(destination) + '\n'
if (destination === 'down') {
  process.stderr.write('ssh: connect to host down port 22: Connection timed out\n')
  process.exit(255)
}
const acceptNew = args.includes('StrictHostKeyChecking=accept-new')
if (destination === 'unknown' && !acceptNew) {
  process.stderr.write(key + 'Host key verification failed.\n')
  process.exit(255)
}
if (destination === 'changed') {
  process.stderr.write('WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!\n' + key)
  process.exit(255)
}
if (probe) process.stderr.write(key)

// `ssh -N -D <bind>` opens a local SOCKS endpoint and runs no remote command: the stand-in binds the port it is
// given, refuses any bind address that is not the loopback interface, and holds the port until it is terminated.
// FAKE_SSH_TUNNEL_EXIT makes it exit at once, FAKE_SSH_TUNNEL_SILENT makes it never bind, and
// FAKE_SSH_TUNNEL_GRANDCHILD_PATH with FAKE_SSH_TUNNEL_GRANDCHILD_DELAY starts one grandchild that writes its file
// after the delay, so a test can prove that a tunnel's whole process range is removed.
const forward = args.indexOf('-D')
if (forward >= 0) {
  const bind = args[forward + 1] ?? ''
  const separatorIndex = bind.lastIndexOf(':')
  const host = bind.slice(0, separatorIndex)
  const port = Number(bind.slice(separatorIndex + 1))
  if (host !== '127.0.0.1') {
    process.stderr.write('ssh: bind: Cannot assign requested address\n')
    process.exit(255)
  }
  if (process.env.FAKE_SSH_TUNNEL_EXIT === '1') {
    process.stderr.write('ssh: Could not request local forwarding.\n')
    process.exit(255)
  }
  if (process.env.FAKE_SSH_TUNNEL_SILENT !== '1') {
    createServer(socket => { socket.destroy() }).listen(port, host)
  }
  const grandchildPath = process.env.FAKE_SSH_TUNNEL_GRANDCHILD_PATH
  if (grandchildPath !== undefined) {
    spawn(process.execPath, ['-e', 'setTimeout(() => require("node:fs").writeFileSync(process.argv[1], "late"), Number(process.argv[2]))', grandchildPath, process.env.FAKE_SSH_TUNNEL_GRANDCHILD_DELAY ?? '1500'], { stdio: 'ignore' })
  }
  // The client holds its port until it is terminated, so nothing after this block runs.
  setInterval(() => {}, 60_000)
  await new Promise(() => {})
}

const words = command.map(unquote)
if (process.env.FAKE_SSH_MODE === 'exec' && words[0] === 'ssh') {
  if (process.env.FAKE_SSH_NESTED_SHELL === 'non-posix') {
    process.stderr.write('csh: Bad quote.\n')
    process.exit(1)
  }
  // The jump host's login shell hands the inner words to its own ssh client, which this stand-in plays as well.
  const inner = spawnSync(process.execPath, [process.argv[1], ...words.slice(1)], {
    stdio: ['ignore', 'inherit', 'inherit'],
    env: { ...process.env, FAKE_SSH_INNER: '1' },
  })
  process.exit(inner.error === undefined ? inner.status ?? 1 : 127)
}
if (probe) process.exit(0)
if (process.env.FAKE_SSH_MODE !== 'exec') {
  process.stdout.write('ran:' + command.join(' '))
  process.exit(0)
}

const hang = process.env.FAKE_SSH_HANG
if (hang !== undefined && hang.length > 0 && words.join(' ').includes(hang)) {
  // The remote host never answers; the caller's own budget ends the connection.
  setTimeout(() => {}, 60_000)
} else {
  const endpoint = process.env.FAKE_SSH_EGRESS_URL
  const remote = words.map(word => endpoint !== undefined && /^https?:\/\//.test(word) ? endpoint : word)
  if (remote.length === 0) process.exit(1)
  // FAKE_SSH_REMOTE marks the child as running on the stand-in remote host, so a declared probe can tell the two apart.
  const result = spawnSync(remote[0], remote.slice(1), {
    stdio: ['ignore', 'inherit', 'inherit'],
    env: { ...process.env, FAKE_SSH_REMOTE: '1' },
  })
  process.exit(result.error === undefined ? result.status ?? 1 : 127)
}
