// Stand-in for the scp client: it records every invocation and moves the file the way the legacy protocol does, by
// handing the remote path to the remote login shell. The remote operand is \`destination:'quoted path'\`, so the
// stand-in unquotes the path before it copies, and a path that arrives unquoted would be copied with its quotes.
//
// FAKE_SCP_FAIL=1 makes the transfer fail, which is how a test proves that a failed transfer is reported.
import { appendFileSync, copyFileSync } from 'node:fs'
import { unquote } from './remote-shell.mjs'

const args = process.argv.slice(2)
const log = process.env.FAKE_SCP_LOG
if (log !== undefined) appendFileSync(log, JSON.stringify(args) + '\n')

const separator = args.indexOf('--')
const operands = separator >= 0 ? args.slice(separator + 1) : []
if (operands.length !== 2) {
  process.stderr.write('usage: scp [options] -- source target\n')
  process.exit(1)
}
if (process.env.FAKE_SCP_FAIL === '1') {
  process.stderr.write('scp: Connection closed\n')
  process.exit(1)
}

/**
 * One operand as a path on this machine. A remote operand is `destination:'quoted path'`, so the colon that starts
 * the quoted path marks it; a local path is used as it is.
 */
function path(word) {
  const colon = word.indexOf(":'")
  return colon < 0 ? word : unquote(word.slice(colon + 1))
}

try {
  copyFileSync(path(operands[0]), path(operands[1]))
} catch (error) {
  process.stderr.write('scp: ' + (error instanceof Error ? error.message : String(error)) + '\n')
  process.exit(1)
}
