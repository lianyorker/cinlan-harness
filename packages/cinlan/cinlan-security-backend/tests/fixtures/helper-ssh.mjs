// Stand-in for the ssh client the official helper channel spawns: it plays the
// master connection the official service opens with `ssh -T -M -S <control> …`
// and the control commands it issues for one forwarded stream. The helper it
// runs is the real one, so every request, stream, and digest check travels the
// official protocol.
//
// FAKE_HELPER_SSH_ENTRY names the helper entry to run; FAKE_HELPER_SSH_MODE=missing
// makes the "remote host" answer that no helper is installed; FAKE_HELPER_SSH_LOG
// records every invocation.
import { spawn } from 'node:child_process'
import { createServer, createConnection } from 'node:net'
import { appendFileSync, existsSync, unlinkSync } from 'node:fs'

const args = process.argv.slice(2)
const log = process.env.FAKE_HELPER_SSH_LOG
if (log !== undefined) appendFileSync(log, JSON.stringify(args) + '\n')

const controlPath = args.includes('-S') ? args[args.indexOf('-S') + 1] : undefined
const operation = args.indexOf('-O')

/** Answer one `-O forward` or `-O cancel` control command through the master's control socket. */
function control() {
  const forward = args.indexOf('-L')
  const [local, remote] = (args[forward + 1] ?? '').split(':')
  const socket = createConnection(controlPath)
  let answer = ''
  socket.on('error', () => { process.exit(1) })
  socket.on('data', chunk => { answer += chunk })
  socket.on('close', () => { process.exit(answer.trim() === 'ok' ? 0 : 1) })
  socket.on('connect', () => { socket.write(JSON.stringify({ operation: args[operation + 1], local, remote }) + '\n') })
}

/** Play the master connection: own the control socket, forward streams, and run the helper on the channel. */
async function master() {
  const forwards = new Map()
  const server = createServer(connection => {
    let buffer = ''
    connection.on('error', () => {})
    connection.on('data', chunk => {
      buffer += chunk
      for (let index = buffer.indexOf('\n'); index >= 0; index = buffer.indexOf('\n')) {
        const request = JSON.parse(buffer.slice(0, index))
        buffer = buffer.slice(index + 1)
        if (request.operation === 'forward') {
          if (existsSync(request.local)) unlinkSync(request.local)
          const listener = createServer(socket => {
            const upstream = createConnection(request.remote)
            socket.on('error', () => {})
            upstream.on('error', () => { socket.destroy() })
            socket.pipe(upstream)
            upstream.pipe(socket)
          })
          listener.on('error', () => { connection.end('fail\n') })
          listener.listen(request.local, () => {
            forwards.set(request.local, listener)
            connection.end('ok\n')
          })
        } else {
          const listener = forwards.get(request.local)
          forwards.delete(request.local)
          listener?.close()
          connection.end('ok\n')
        }
      }
    })
  })
  await new Promise(resolve => { server.listen(controlPath, resolve) })
  if (process.env.FAKE_HELPER_SSH_MODE === 'missing') {
    process.stderr.write('bash: /opt/clh/helper.js: No such file or directory\n')
    server.close()
    process.exit(127)
  }
  const child = spawn(process.execPath, ['--experimental-transform-types', '--disable-sigusr1', process.env.FAKE_HELPER_SSH_ENTRY], { stdio: 'inherit' })
  child.on('exit', code => { server.close(); process.exit(code ?? 0) })
  process.on('SIGTERM', () => { child.kill('SIGTERM'); server.close(); process.exit(0) })
}

if (operation >= 0 && controlPath !== undefined) control()
else await master()
