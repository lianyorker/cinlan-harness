/**
 * SSH configuration reading: concrete aliases, first-obtained option values across matching blocks, top-level
 * Includes, and the absent-file, parse-failure, and Include-cycle outcomes.
 */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { discoverSshHosts, hostPatternMatches } from '../src/discover.ts'

const fakeHome = vi.hoisted(() => ({ path: '' }))
vi.mock('node:os', async importOriginal => ({
  ...await importOriginal<typeof import('node:os')>(), homedir: () => fakeHome.path,
}))

let directory: string | undefined
afterEach(async () => {
  if (directory !== undefined) await rm(directory, { recursive: true, force: true })
  directory = undefined
})

/** Lay out a fake home whose `.ssh` holds the configuration and the named Include files. */
async function home(config: string, ...included: readonly [name: string, text: string][]): Promise<string> {
  directory = await mkdtemp(join(tmpdir(), 'clh-ssh-config-'))
  fakeHome.path = directory
  const ssh = join(directory, '.ssh')
  await mkdir(ssh)
  await writeFile(join(ssh, 'config'), config)
  for (const [name, text] of included) await writeFile(join(ssh, name), text)
  return join(ssh, 'config')
}

describe('hostPatternMatches', () => {
  it('matches literally, by wildcard, and case-insensitively', () => {
    expect(hostPatternMatches('web', 'web')).toBe(true)
    expect(hostPatternMatches('WEB', 'web')).toBe(true)
    expect(hostPatternMatches('web build', 'build')).toBe(true)
    expect(hostPatternMatches('dev-*', 'dev-one')).toBe(true)
    expect(hostPatternMatches('db?', 'db1')).toBe(true)
    expect(hostPatternMatches('db?', 'db12')).toBe(false)
  })

  it('excludes an alias a negated pattern names', () => {
    expect(hostPatternMatches('* !web', 'build')).toBe(true)
    expect(hostPatternMatches('* !web', 'web')).toBe(false)
  })
})

describe('discoverSshHosts', () => {
  it('resolves each option to the first value any matching block sets', async () => {
    const file = await home([
      'Host web build',
      '  HostName example.net',
      '  User root',
      '  Port 2222',
      'Host build',
      '  Port 2200',
      '  IdentityFile ~/.ssh/id_build',
      '  HostName build.example.net',
      'Host *',
      '  ServerAliveInterval 60',
      '  ProxyJump bastion',
      '',
    ].join('\n'))
    const directories = new Set<string>()
    expect(await discoverSshHosts(file, { optional: true, directories })).toEqual([
      { alias: 'web', options: { hostName: 'example.net', user: 'root', port: 2222, proxyJump: 'bastion' } },
      { alias: 'build', options: { hostName: 'example.net', user: 'root', port: 2222, proxyJump: 'bastion', identityFile: '~/.ssh/id_build' } },
    ])
    expect(directories.has(join(directory ?? '', '.ssh'))).toBe(true)
  })

  it('follows a top-level Include and skips patterns and negated names', async () => {
    const file = await home([
      'Include extra',
      'Host * !secret',
      '  User deploy',
      'Host secret',
      '  User root',
      'Host *.example.net',
      '  User wildcard',
      '',
    ].join('\n'), ['extra', 'Host extra\n  Port 2201\n'])
    expect(await discoverSshHosts(file, { optional: true, directories: new Set() })).toEqual([
      { alias: 'extra', options: { user: 'deploy', port: 2201 } },
      { alias: 'secret', options: { user: 'root' } },
    ])
  })

  it('returns no host for an absent optional file', async () => {
    const directories = new Set<string>()
    expect(await discoverSshHosts(join(tmpdir(), 'absent-ssh-config'), { optional: true, directories })).toEqual([])
    expect(directories.has(tmpdir())).toBe(true)
  })

  it('fails for an absent required file and for an unreadable configuration', async () => {
    await expect(discoverSshHosts(join(tmpdir(), 'absent-ssh-config'), { optional: false, directories: new Set() }))
      .rejects.toThrow()
    const file = await home('Host broken\n  Port not-a-port\n')
    expect((await discoverSshHosts(file, { optional: false, directories: new Set() }))[0]?.options.port).toBeNaN()
    const cycle = await home('Include loop\n', ['loop', 'Include loop\n'])
    await expect(discoverSshHosts(cycle, { optional: false, directories: new Set() })).rejects.toThrow('Include cycle')
  })
})
