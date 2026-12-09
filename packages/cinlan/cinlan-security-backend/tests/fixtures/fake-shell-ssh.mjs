// Stand-in for the ssh client of a persistent terminal: it answers a probe and a
// configuration read the way the probe client does, and otherwise behaves like a
// remote login shell on the channel's terminal. It answers "echo <text>", starts
// a grandchild that writes a file after a delay on "spawn <path> <delayMs>", and
// exits on "exit", so a test can prove that closing the channel removes the
// whole process range.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'

const args = process.argv.slice(2)
const separator = args.indexOf('--')
const destination = separator >= 0 ? args[separator + 1] : ''

const configuration = args.indexOf('-G')
if (configuration >= 0) {
  process.stdout.write('stricthostkeychecking yes\n')
  process.stdout.write('forwardagent no\n')
  process.exit(0)
}
if (args.includes('-v')) {
  const fingerprint = createHash('sha256').update(destination).digest('base64').slice(0, 43)
  process.stderr.write('debug1: Server host key: ssh-ed25519 SHA256:' + fingerprint + '\n')
  process.exit(0)
}

process.stdout.write('ready\n')

// FAKE_SHELL_GRANDCHILD_PATH and FAKE_SHELL_GRANDCHILD_DELAY start one grandchild that writes its file after the
// delay, so a test can prove that closing the channel removes the whole process range without writing to the terminal.
const grandchildPath = process.env.FAKE_SHELL_GRANDCHILD_PATH
if (grandchildPath !== undefined) {
  spawn(process.execPath, ['-e', 'setTimeout(() => require("node:fs").writeFileSync(process.argv[1], "late"), Number(process.argv[2]))', grandchildPath, process.env.FAKE_SHELL_GRANDCHILD_DELAY ?? '1500'], { stdio: 'ignore' })
}

let buffer = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', chunk => {
  buffer += chunk
  for (let index = buffer.indexOf('\n'); index >= 0; index = buffer.indexOf('\n')) {
    const line = buffer.slice(0, index).replace(/\r$/, '').trim()
    buffer = buffer.slice(index + 1)
    // The answer is prefixed, so a test never mistakes the terminal's own echo of the input for the reply.
    if (line.length > 0) process.stdout.write('answered:' + line + '\n')
    if (line === 'exit') process.exit(0)
  }
})
process.stdin.on('end', () => { process.stdout.write('stdin-end\n') })
