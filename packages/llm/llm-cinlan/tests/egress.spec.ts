import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { installProxyFromEnvironment } from '@cinlan/clh-http-proxy'

let seen: string[] = []
let proxy: Server
let proxyUrl: string

beforeAll(async () => {
  proxy = createServer((request, response) => {
    seen.push(`REQ ${request.url ?? ''}`)
    response.writeHead(502); response.end('fake-proxy')
  })
  proxy.on('connect', (request, socket) => {
    seen.push(`CONNECT ${request.url ?? ''}`)
    socket.write('HTTP/1.1 502 Bad Gateway\r\n\r\n'); socket.end()
  })
  const a = await new Promise<AddressInfo>((r) => { proxy.listen(0, '127.0.0.1', () => { r(proxy.address() as AddressInfo) }) })
  proxyUrl = `http://127.0.0.1:${String(a.port)}`
})
afterAll(async () => { await new Promise<void>((r) => { proxy.close(() => { r() }) }) })

/** The launch environment of a user who exported one proxy for both schemes. */
function proxyEnv(): { get(name: string): { value: string } | undefined } {
  return { get: name => (name === 'HTTP_PROXY' || name === 'HTTPS_PROXY' ? { value: proxyUrl } : undefined) }
}
async function observe(run: () => Promise<unknown>): Promise<string[]> {
  seen = []
  const dispose = await installProxyFromEnvironment(proxyEnv(), () => undefined)
  try { await run().catch(() => undefined) } finally { await dispose() }
  return seen
}
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { vi } from 'vitest'
import { Context } from '@cinlan/cordis'
import LlmRuntime from '@cinlan/clh-llm'
import DeepSeekLlmApiExtensionRegistry from '@cinlan/clh-cinlan-llm-api-extensions'
import * as LlmDeepSeek from '@cinlan/clh-llm-cinlan-api-key'
import DeepSeekAuth from '@cinlan/clh-cinlan-auth'

let home: string
beforeAll(() => {
  home = mkdtempSync(join(tmpdir(), 'dsh-cinlan-egress-'))
  vi.stubEnv('CLH_HOME', home)
  vi.stubEnv('DEEPSEEK_API_KEY', 'probe-key')
})
afterAll(() => {
  vi.unstubAllEnvs()
  rmSync(home, { recursive: true, force: true })
})

/** Drive the shipping adapter's Messages request at an unresolvable endpoint. */
async function streamOnce(): Promise<void> {
  const ctx = new Context()
  await ctx.plugin(LlmRuntime)
  await ctx.plugin(DeepSeekLlmApiExtensionRegistry)
  await ctx.plugin(DeepSeekAuth)
  await ctx.plugin(LlmDeepSeek, { baseURL: 'http://cinlan-probe.invalid/v1', models: [{ id: 'm' }] })
  for await (const _chunk of ctx.llm.stream({ provider: 'cinlan-official', model: 'm', messages: [] })) {
    // The endpoint never answers; the proxy record is the assertion.
  }
}

describe('llm-cinlan egress', () => {
  it('sends the Messages request through the proxy', async () => {
    const observed = await observe(streamOnce)
    expect(observed.join('|')).toContain('cinlan-probe.invalid')
  })
})
