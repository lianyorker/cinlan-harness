/** Release family discovery, publish order, tag naming, and the bump judgements. */

import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { officialClientBuildEnvironment, writeClientBuildRecord } from '../client-build-environment.ts'
import { ON_DEMAND_BUNDLES } from '../../packages/util/official-bundles/src/bundles.ts'
import { publishableReleaseFamily, releaseFamily, type ReleaseMember } from './families.ts'
import { compareVersions, nextVendorVersion, planPerPackage, planShared, reachesPayload } from './bump.ts'

/**
 * A release member standing in for a manifest on disk.
 * @param directory - repository-relative package directory.
 * @param name - package name.
 * @param manifest - manifest fields the subject reads.
 * @returns The member.
 */
function member(directory: string, name: string, manifest: Record<string, unknown> = {}): ReleaseMember {
  return { directory, name, version: '0.0.1', manifest }
}

const roots: string[] = []

function write(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}

function buildFixture(environment: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'clh-release-build-'))
  roots.push(root)
  write(join(root, 'package.json'), `${JSON.stringify({ version: environment.CLH_CLIENT_VERSION ?? '0.0.1' })}\n`)
  write(join(root, 'apps/web/dist/index.html'), '<main></main>')
  write(join(root, 'packages/client/example/lib/client.js'), 'module.exports = {}\n')
  writeClientBuildRecord(root, environment)
  return root
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
  vi.unstubAllEnvs()
})

describe('release families', () => {
  it('publishes all current experimental packages', () => {
    const members = releaseFamily('clh').members(resolve(import.meta.dirname, '../..'))

    expect(members
      .filter(member => member.directory.startsWith('packages/experimental/'))
      .map(member => member.name)).toEqual([
      '@cinlan/clh-experimental-api-speech-to-text',
      '@cinlan/clh-experimental-auto-review',
      '@cinlan/clh-experimental-badge-skill-bundle',
      '@cinlan/clh-experimental-browser-use-chrome-devtools-mcp',
      '@cinlan/clh-experimental-browser-use-playwright-mcp',
      '@cinlan/clh-experimental-browser-use-runtime',
      '@cinlan/clh-experimental-browser-use-stagehand-native',
      '@cinlan/clh-experimental-claude-code-mods',
      '@cinlan/clh-experimental-client-ui-claude-code-mods',
      '@cinlan/clh-client-ui-connectors',
      '@cinlan/clh-experimental-client-ui-cot-translation',
      '@cinlan/clh-experimental-client-ui-forge',
      '@cinlan/clh-client-ui-office-frame-forwarding',
      '@cinlan/clh-client-ui-read-aloud',
      '@cinlan/clh-client-ui-sidechat',
      '@cinlan/clh-experimental-client-ui-stats',
      '@cinlan/clh-experimental-client-ui-voice-input',
      '@cinlan/clh-experimental-computer-use-cua-driver-mcp',
      '@cinlan/clh-experimental-computer-use-cua-driver-native',
      '@cinlan/clh-experimental-cot-translation-bundle',
      '@cinlan/clh-cua-bundle',
      '@cinlan/clh-cua-macos',
      '@cinlan/clh-cua-mcp',
      '@cinlan/clh-cua-windows',
      '@cinlan/clh-cua',
      '@cinlan/clh-cinlan-chat-import',
      '@cinlan/clh-environment-local',
      '@cinlan/clh-environment-ssh-config',
      '@cinlan/clh-environment-ssh',
      '@cinlan/clh-environment',
      '@cinlan/clh-experimental-forge-bundle',
      '@cinlan/clh-experimental-forge-github',
      '@cinlan/clh-forge-gitlab',
      '@cinlan/clh-experimental-forge-session',
      '@cinlan/clh-experimental-forge',
      '@cinlan/clh-frame-forwarding',
      '@cinlan/clh-hook-protocol',
      '@cinlan/clh-hooks-claude-code',
      '@cinlan/clh-hooks-codex',
      '@cinlan/clh-im-bundle',
      '@cinlan/clh-im-session-commands',
      '@cinlan/clh-im',
      '@cinlan/clh-experimental-inspector-profile',
      '@cinlan/clh-experimental-inspector',
      '@cinlan/clh-experimental-liveshare-protocol',
      '@cinlan/clh-experimental-liveshare',
      '@cinlan/clh-llm-mock',
      '@cinlan/clh-office-frame-forwarding-bundle',
      '@cinlan/clh-experimental-plugin-market-bundle',
      '@cinlan/clh-experimental-ralph-bundle',
      '@cinlan/clh-read-aloud-bundle',
      '@cinlan/clh-read-aloud',
      '@cinlan/clh-sandbox-policy-git',
      '@cinlan/clh-experimental-session-inspector',
      '@cinlan/clh-experimental-session-search',
      '@cinlan/clh-session-title-all-prompts-llm',
      '@cinlan/clh-experimental-session-titles-bundle',
      '@cinlan/clh-skill-badge',
      '@cinlan/clh-speech-to-text-cinlan',
      '@cinlan/clh-experimental-speech-to-text-sensevoice',
      '@cinlan/clh-experimental-speech-to-text',
      '@cinlan/clh-experimental-subagent-oar',
      '@cinlan/clh-experimental-terminal-bundle',
      '@cinlan/clh-terminal-panel',
      '@cinlan/clh-text-to-speech-cinlan',
      '@cinlan/clh-text-to-speech',
      '@cinlan/clh-timeline',
      '@cinlan/clh-tool-ralph',
      '@cinlan/clh-tool-session-query',
      '@cinlan/clh-experimental-tool-subagent-oar',
      '@cinlan/clh-tool-terminal',
      '@cinlan/clh-experimental-tool-worktree',
      '@cinlan/clh-experimental-translator',
      '@cinlan/clh-experimental-voice-input-bundle',
      '@cinlan/clh-webhook-github',
      '@cinlan/clh-webhook',
      '@cinlan/clh-experimental-webworker-packer',
      '@cinlan/clh-experimental-webworker-runtime',
      '@cinlan/clh-experimental-worktree',
    ])
  })

  it('excludes private applications from the publish set', () => {
    const root = mkdtempSync(join(tmpdir(), 'clh-release-private-'))
    roots.push(root)
    write(join(root, 'apps/public/package.json'), '{"name":"@cinlan/clh-public","version":"0.0.1"}\n')
    write(join(root, 'apps/private/package.json'), '{"name":"@cinlan/clh-private","version":"0.0.1","private":true}\n')

    expect(releaseFamily('clh').members(root).map(entry => entry.name)).toEqual(['@cinlan/clh-public'])
  })

  it('publishes unlisted experimental packages while retaining private exclusions', () => {
    const root = mkdtempSync(join(tmpdir(), 'clh-release-experimental-'))
    roots.push(root)
    write(join(root, 'packages/experimental/prototype/package.json'), JSON.stringify({
      name: '@cinlan/clh-experimental-prototype',
      version: '0.0.1',
      publishConfig: { access: 'public' },
    }))
    write(join(root, 'packages/experimental/inspector/package.json'), JSON.stringify({
      name: '@cinlan/clh-experimental-inspector',
      version: '0.0.1',
      private: true,
    }))

    expect(releaseFamily('clh').members(root).map(entry => entry.name)).toEqual([
      '@cinlan/clh-experimental-prototype',
    ])
  })

  it('bumps private clh workspaces without adding release tags', () => {
    const root = mkdtempSync(join(tmpdir(), 'clh-release-version-'))
    roots.push(root)
    write(join(root, 'package.json'), '{"version":"0.0.1"}\n')
    write(join(root, 'apps/desktop/package.json'), '{"version":"0.0.1","private":true}\n')
    write(join(root, 'packages/experimental/prototype/package.json'), '{"version":"0.0.1","private":true}\n')
    write(join(root, 'packages/core/unselected/package.json'), '{"version":"0.0.1"}\n')

    const clh = releaseFamily('clh')
    const published = member('packages/core/published', '@cinlan/clh-published')
    const { planned } = planShared(clh, root, [published], '0.0.2')

    expect(planned.map(entry => ({ path: entry.manifestPath, tag: entry.tag }))).toEqual([
      { path: 'package.json', tag: undefined },
      { path: 'packages/core/published/package.json', tag: 'clh-v0.0.2' },
      { path: 'apps/desktop/package.json', tag: undefined },
      { path: 'packages/experimental/prototype/package.json', tag: undefined },
    ])
  })

  it.each(['0.0.2-alpha.1', '0.0.2-canary.1', '0.0.2-rc.1'])(
    'accepts the explicit clh prerelease version %s',
    (version) => {
      const root = mkdtempSync(join(tmpdir(), 'clh-release-prerelease-'))
      roots.push(root)
      write(join(root, 'package.json'), '{"version":"0.0.1"}\n')

      const clh = releaseFamily('clh')
      const published = member('packages/core/published', '@cinlan/clh-published')
      const plan = planShared(clh, root, [published], version)

      expect(plan.version).toBe(version)
      expect(plan.planned[1]?.tag).toBe(`clh-v${version}`)
    },
  )

  it('names one tag for the whole clh family and one per vendored package', () => {
    const clh = releaseFamily('clh')
    const vendor = releaseFamily('vendor')
    const cli = member('apps/cli', '@cinlan/clh')
    const cordis = { ...member('vendor/cordis', '@cinlan/cordis'), version: '4.0.1' }

    expect(clh.tagFor(cli)).toBe('clh-v0.0.1')
    expect(vendor.tagFor(cordis)).toBe('vendor-cordis-v4.0.1')
    // The prefix is constructed, not recovered from a tag: a version with a
    // hyphen would defeat any suffix-stripping.
    expect(vendor.tagPrefixFor({ ...cordis, version: '4.0.0-rc.7' })).toBe('vendor-cordis-v')
    expect(vendor.tagFor({ ...cordis, version: '4.0.0-rc.7' })).toBe('vendor-cordis-v4.0.0-rc.7')
  })

  it('assigns alpha and canary dist-tags only to clh releases', () => {
    const clh = releaseFamily('clh')
    const vendor = releaseFamily('vendor')

    expect(clh.distTagForVersion('0.0.2-alpha.1')).toBe('alpha')
    expect(clh.distTagForVersion('0.0.2-canary.1')).toBe('canary')
    expect(clh.distTagForVersion('0.0.2-rc.1')).toBe('next')
    expect(clh.distTagForVersion('0.0.2')).toBeUndefined()
    expect(vendor.distTagForVersion('4.0.1-alpha.1')).toBe('next')
    expect(vendor.distTagForVersion('4.0.1-canary.1')).toBe('next')
  })

  it('rejects a family whose members disagree on the shared version', () => {
    const clh = releaseFamily('clh')
    const members = [member('apps/cli', '@cinlan/clh'), { ...member('apps/web', '@cinlan/clh-web-frontend'), version: '0.0.2' }]

    expect(() => { clh.verifyVersions(members) }).toThrow(/must share one version/)
    expect(() => { clh.verifyVersions([members[0]!]) }).not.toThrow()
  })

  it('accepts independent vendored versions and rejects an unpublishable one', () => {
    const vendor = releaseFamily('vendor')
    const members = [
      { ...member('vendor/cordis', '@cinlan/cordis'), version: '4.0.1' },
      { ...member('vendor/cosmokit', '@cinlan/cosmokit'), version: '1.8.2' },
    ]

    expect(() => { vendor.verifyVersions(members) }).not.toThrow()
    expect(() => { vendor.verifyVersions([{ ...members[0]!, version: 'latest' }]) }).toThrow(/unpublishable version/)
  })

  it('requires a current official client build only for clh artifacts', () => {
    const clh = releaseFamily('clh')
    const vendor = releaseFamily('vendor')
    const officialEnvironment = officialClientBuildEnvironment(resolve(import.meta.dirname, '../..'))
    vi.stubEnv('CLH_CLIENT_COMMIT_HASH', officialEnvironment.CLH_CLIENT_COMMIT_HASH)
    const official = buildFixture(officialEnvironment)
    const defaultBuild = buildFixture({})
    const missing = join(defaultBuild, 'missing')
    write(join(missing, 'package.json'), `${JSON.stringify({ version: officialEnvironment.CLH_CLIENT_VERSION })}\n`)

    expect(() => { clh.verifyBuildArtifacts(official) }).not.toThrow()
    expect(() => { clh.verifyBuildArtifacts(defaultBuild) }).toThrow(/CLH_CLIENT_TITLE/)
    expect(() => { clh.verifyBuildArtifacts(missing) }).toThrow(/record.*missing/)
    expect(() => { vendor.verifyBuildArtifacts(missing) }).not.toThrow()

    write(join(official, 'packages/client/example/lib/client.js'), 'module.exports = { changed: true }\n')
    expect(() => { clh.verifyBuildArtifacts(official) }).toThrow(/artifacts differ/)
  })

  it('publishes a dependency before its consumer, and orders ties by name', () => {
    const clh = releaseFamily('clh')
    const members = [
      member('packages/a/consumer', '@cinlan/clh-consumer', { dependencies: { '@cinlan/clh-library': 'workspace:^' } }),
      member('packages/a/library', '@cinlan/clh-library'),
      member('packages/a/zebra', '@cinlan/clh-zebra'),
    ]

    expect(clh.publishOrder(members).order.map(entry => entry.name)).toEqual([
      '@cinlan/clh-library',
      '@cinlan/clh-consumer',
      '@cinlan/clh-zebra',
    ])
  })

  it('publishes on-demand catalog members before clh without adding installed dependencies', () => {
    const clh = member('apps/cli', '@cinlan/clh')
    const providers = ON_DEMAND_BUNDLES.map(name => member(`packages/subagent/${name}`, name))
    const plan = releaseFamily('clh').publishOrder([clh, ...providers])
    expect(plan.order.map(entry => entry.name)).toEqual([...ON_DEMAND_BUNDLES.toSorted(), clh.name])
    expect(clh.manifest).toEqual({})
    expect(plan.droppedPeerEdges).toEqual([])
  })

  it('rejects an advertised provider missing from the public release family', () => {
    expect(() => releaseFamily('clh').publishOrder([member('apps/cli', '@cinlan/clh')]))
      .toThrow('Official catalog prerequisite')
  })

  it('keeps catalog prerequisites ahead of a clh peer declaration', () => {
    const clh = member('apps/cli', '@cinlan/clh')
    const providers = ON_DEMAND_BUNDLES.map(name => member(`packages/subagent/${name}`, name, {
      peerDependencies: { '@cinlan/clh': 'workspace:*' },
    }))
    const plan = releaseFamily('clh').publishOrder([clh, ...providers])
    expect(plan.order.map(entry => entry.name)).toEqual([...ON_DEMAND_BUNDLES.toSorted(), clh.name])
    expect(plan.droppedPeerEdges).toEqual(ON_DEMAND_BUNDLES.toSorted().map(name => ({ consumer: name, peer: clh.name })))
  })

  it.each(['dependencies', 'optionalDependencies', 'peerDependencies'])(
    'requires exact packed CLH %s while preserving external ranges', (section) => {
      const pkg = member('packages/example/provider', '@cinlan/clh-provider')
      const family = releaseFamily('clh')
      const manifest = { name: pkg.name, version: pkg.version, [section]: { '@cinlan/clh-tools': pkg.version, external: '^4.0.0' } }
      expect(() => { family.validatePackedManifest(pkg, manifest) }).not.toThrow()
      for (const range of ['workspace:*', '^0.0.1', '~0.0.1', '0.0.2', '*']) {
        expect(() => { family.validatePackedManifest(pkg, { ...manifest, [section]: { '@cinlan/clh-tools': range } }) })
          .toThrow(`packed ${section}.@cinlan/clh-tools must equal`)
      }
    },
  )

  it('checks packed identities and preserves independent vendor versions', () => {
    const pkg = member('vendor/example', '@cinlan/example')
    const family = releaseFamily('vendor')
    expect(() => { family.validatePackedManifest(pkg, { name: pkg.name, version: pkg.version, dependencies: { '@cinlan/clh-tools': '^4.0.0' } }) })
      .not.toThrow()
    expect(() => { family.validatePackedManifest(pkg, { name: '@cinlan/other', version: pkg.version }) }).toThrow('packed identity')
    expect(() => { family.validatePackedManifest(pkg, { name: pkg.name, version: '0.0.2' }) }).toThrow('packed identity')
  })

  it('reports a runtime dependency cycle instead of emitting an arbitrary order', () => {
    const clh = releaseFamily('clh')
    const members = [
      member('packages/a/left', '@cinlan/clh-left', { dependencies: { '@cinlan/clh-right': 'workspace:^' } }),
      member('packages/a/right', '@cinlan/clh-right', { dependencies: { '@cinlan/clh-left': 'workspace:^' } }),
    ]

    expect(() => { clh.publishOrder(members) }).toThrow(/dependency cycle/)
  })

  it('publishes a peer before its consumer', () => {
    const clh = releaseFamily('clh')
    const members = [
      member('packages/a/consumer', '@cinlan/clh-consumer', { peerDependencies: { '@cinlan/clh-zebra': 'workspace:^' } }),
      member('packages/a/zebra', '@cinlan/clh-zebra'),
    ]

    // Name order alone would place the consumer first; the peer edge moves it.
    expect(clh.publishOrder(members).order.map(entry => entry.name)).toEqual([
      '@cinlan/clh-zebra',
      '@cinlan/clh-consumer',
    ])
  })

  it('orders around a peer cycle rather than refusing to publish, and reports the edge it dropped', () => {
    const clh = releaseFamily('clh')
    const members = [
      member('packages/a/left', '@cinlan/clh-left', { peerDependencies: { '@cinlan/clh-right': 'workspace:^' } }),
      member('packages/a/right', '@cinlan/clh-right', { peerDependencies: { '@cinlan/clh-left': 'workspace:^' } }),
    ]

    // Sibling packages declare each other as peers, and npm treats an unmet peer
    // as a warning, so this pair has to publish rather than fail the release.
    const plan = clh.publishOrder(members)
    expect(plan.order.map(entry => entry.name)).toEqual([
      '@cinlan/clh-right',
      '@cinlan/clh-left',
    ])
    // One of the two edges has to give, and which one it is belongs in the log.
    expect(plan.droppedPeerEdges).toEqual([
      { consumer: '@cinlan/clh-right', peer: '@cinlan/clh-left' },
    ])
  })

  it('honours an install edge even when a peer cycle surrounds it', () => {
    const clh = releaseFamily('clh')
    const members = [
      member('packages/a/base', '@cinlan/clh-base', { peerDependencies: { '@cinlan/clh-consumer': 'workspace:^' } }),
      member('packages/a/consumer', '@cinlan/clh-consumer', {
        dependencies: { '@cinlan/clh-base': 'workspace:^' },
        peerDependencies: { '@cinlan/clh-base': 'workspace:^' },
      }),
    ]

    // The install edge is absolute: base publishes first, and the peer edge that
    // would reverse it is the one dropped.
    const plan = clh.publishOrder(members)
    expect(plan.order.map(entry => entry.name)).toEqual([
      '@cinlan/clh-base',
      '@cinlan/clh-consumer',
    ])
    expect(plan.droppedPeerEdges).toEqual([
      { consumer: '@cinlan/clh-base', peer: '@cinlan/clh-consumer' },
    ])
  })

  it('refuses an order that would publish a consumer before a dependency it installs', () => {
    const clh = releaseFamily('clh')
    const members = [
      member('packages/a/alpha', '@cinlan/clh-alpha', { peerDependencies: { '@cinlan/clh-bravo': 'workspace:^' } }),
      member('packages/a/bravo', '@cinlan/clh-bravo', { peerDependencies: { '@cinlan/clh-charlie': 'workspace:^' } }),
      member('packages/a/charlie', '@cinlan/clh-charlie', { dependencies: { '@cinlan/clh-alpha': 'workspace:^' } }),
    ]

    // A cycle of two peer edges closed by one install edge: dropping a peer edge
    // would order this, and the traversal drops the install edge instead. That
    // order would publish charlie before the alpha it installs, so it is refused
    // here rather than published.
    expect(() => { clh.publishOrder(members) }).toThrow(/no publish order honours @cinlan\/clh-charlie -> @cinlan\/clh-alpha/)
  })

  it('ignores devDependencies when ordering', () => {
    const clh = releaseFamily('clh')
    const members = [
      member('packages/a/alpha', '@cinlan/clh-alpha', { devDependencies: { '@cinlan/clh-zebra': 'workspace:^' } }),
      member('packages/a/zebra', '@cinlan/clh-zebra'),
    ]

    // A dev dependency is absent from the published package, so it must not move
    // the consumer behind it.
    expect(clh.publishOrder(members).order.map(entry => entry.name)).toEqual([
      '@cinlan/clh-alpha',
      '@cinlan/clh-zebra',
    ])
  })

  it('accepts the harness payload and keeps upstream payloads for vendored packages', () => {
    const clh = releaseFamily('clh')
    const vendor = releaseFamily('vendor')
    const harness = member('packages/a/library', '@cinlan/clh-library')
    const vendored = member('vendor/cordis', '@cinlan/cordis')

    expect(() => { clh.validatePayload(harness, ['package/lib/index.js', 'package/lib/index.js.map', 'package/src/index.ts']) }).not.toThrow()
    expect(() => { vendor.validatePayload(vendored, ['package/lib/index.js', 'package/src/index.ts']) }).not.toThrow()
    expect(() => { vendor.validatePayload(vendored, []) }).toThrow(/empty tarball/)
  })

  it('requires the installed package payload the staging hook supplies', () => {
    const clh = releaseFamily('clh')
    const installed = member('apps/cli', '@cinlan/clh')

    expect(() => { clh.validatePayload(installed, ['package/lib/index.js', 'package/src/bin.ts']) })
      .toThrow(/@cinlan\/clh packed no documentation/)
    expect(() => { clh.validatePayload(installed, ['package/lib/index.js', 'package/docs/guide.md', 'package/src/bin.ts']) })
      .toThrow(/@cinlan\/clh packed no upgrade guide index/)
    const docs = ['package/docs/guide.md', 'package/docs/upgrade-guide/README.md']
    expect(() => { clh.validatePayload(installed, ['package/lib/index.js', ...docs]) })
      .toThrow(/@cinlan\/clh packed no source/)
    expect(() => { clh.validatePayload(installed, ['package/lib/index.js', ...docs, 'package/src/bin.ts']) })
      .not.toThrow()
  })

  it('drives the installed entry only for the family that publishes one', () => {
    expect(releaseFamily('clh').installedEntry).toEqual({ packageName: '@cinlan/clh', binPath: 'lib/bin.js' })
    expect(releaseFamily('vendor').installedEntry).toBeUndefined()
  })

  it('rejects an unknown family identifier', () => {
    expect(() => { releaseFamily('native') }).toThrow(/unknown release family/)
  })
})

describe('pack-only cinlan family', () => {
  it('selects every private fork package and none of the published members', () => {
    const root = resolve(import.meta.dirname, '../..')
    const cinlan = releaseFamily('cinlan').members(root)
    const published = new Set(releaseFamily('clh').members(root).map(entry => entry.name))

    expect(cinlan.every(entry => entry.manifest.private === true)).toBe(true)
    expect(cinlan.filter(entry => published.has(entry.name))).toEqual([])
    for (const bundle of ['@cinlan/cinlan-account', '@cinlan/cinlan-tasks-bundle',
      '@cinlan/cinlan-mcp-ssh-bundle', '@cinlan/cinlan-security-bundle']) {
      expect(cinlan.map(entry => entry.name)).toContain(bundle)
    }
  })

  it('refuses a public package the clh family already packs', () => {
    const root = mkdtempSync(join(tmpdir(), 'clh-release-cinlan-public-'))
    roots.push(root)
    write(join(root, 'packages/cinlan/public/package.json'), '{"name":"@cinlan/cinlan-public","version":"0.0.1"}\n')

    expect(() => { releaseFamily('cinlan').members(root) }).toThrow(/must stay private/)
  })

  it('accepts independent versions and rejects an unpackable one', () => {
    const cinlan = releaseFamily('cinlan')
    const members = [
      { ...member('packages/cinlan/account', '@cinlan/cinlan-account'), version: '0.2.3-alpha.3' },
      { ...member('packages/cinlan/tasks', '@cinlan/clh-cinlan-tasks'), version: '0.2.3-alpha.2' },
    ]

    expect(() => { cinlan.verifyVersions(members) }).not.toThrow()
    expect(() => { cinlan.verifyVersions([{ ...members[0]!, version: 'latest' }]) }).toThrow(/unpackable version/)
  })

  it('keeps ordinary dependency ranges the clh family would reject', () => {
    const pkg = member('packages/cinlan/tasks', '@cinlan/clh-cinlan-tasks')
    const cinlan = releaseFamily('cinlan')

    expect(() => { cinlan.validatePackedManifest(pkg, {
      name: pkg.name,
      version: pkg.version,
      dependencies: { '@cinlan/clh-tools': '^0.2.3-alpha.2', '@cinlan/cordis': 'workspace:*' },
    }) }).not.toThrow()
    expect(() => { cinlan.validatePackedManifest(pkg, { name: '@cinlan/other', version: pkg.version }) }).toThrow('packed identity')
  })

  it('requires a built lib directory before packing', () => {
    const root = mkdtempSync(join(tmpdir(), 'clh-release-cinlan-build-'))
    roots.push(root)
    write(join(root, 'packages/cinlan/tasks/package.json'), '{"name":"@cinlan/clh-cinlan-tasks","version":"0.0.1","private":true}\n')
    const cinlan = releaseFamily('cinlan')

    expect(() => { cinlan.verifyBuildArtifacts(root) }).toThrow(/has no built lib directory/)
    write(join(root, 'packages/cinlan/tasks/lib/index.js'), 'export const value = 1\n')
    expect(() => { cinlan.verifyBuildArtifacts(root) }).not.toThrow()
  })

  it('requires a nonempty tarball carrying the declared entry point', () => {
    const cinlan = releaseFamily('cinlan')
    const library = member('packages/cinlan/tasks', '@cinlan/clh-cinlan-tasks', { main: 'lib/index.js' })
    const composition = member('packages/cinlan/account', '@cinlan/cinlan-account')

    expect(() => { cinlan.validatePayload(library, ['package/lib/index.js', 'package/src/index.ts']) }).not.toThrow()
    expect(() => { cinlan.validatePayload(library, ['package/src/index.ts']) }).toThrow(/packed no entry point lib\/index\.js/)
    expect(() => { cinlan.validatePayload(library, []) }).toThrow(/empty tarball/)
    expect(() => { cinlan.validatePayload(composition, ['package/cordis.patch.yml']) }).not.toThrow()
  })

  it('is refused by every publishing path', () => {
    expect(publishableReleaseFamily('clh').id).toBe('clh')
    expect(publishableReleaseFamily('vendor').id).toBe('vendor')
    expect(() => { publishableReleaseFamily('cinlan') }).toThrow(/pack-only/)
    expect(() => { publishableReleaseFamily('native') }).toThrow(/unknown release family/)
  })
})

describe('vendored version baseline', () => {
  it('drops an upstream prerelease segment and increments the patch', () => {
    expect(nextVendorVersion('4.0.0-rc.7', undefined)).toBe('4.0.1')
    expect(nextVendorVersion('1.0.0-rc.5', undefined)).toBe('1.0.1')
    expect(nextVendorVersion('1.8.1', undefined)).toBe('1.8.2')
  })

  it('increments from the last published version when a re-sync restored a lower one', () => {
    // Upstream moved rc.7 -> rc.8 after this repository published 4.0.1;
    // incrementing the manifest alone would name 4.0.1 a second time.
    expect(nextVendorVersion('4.0.0-rc.8', '4.0.1')).toBe('4.0.2')
    expect(nextVendorVersion('4.1.0', '4.0.1')).toBe('4.1.1')
  })

  it('appends a rehearsal prerelease without consuming its release numbers', () => {
    // A rehearsal burns 4.0.1-rc.1 and leaves 4.0.1 free, so the stable release
    // that follows takes those same numbers instead of skipping to 4.0.2.
    expect(nextVendorVersion('4.0.0-rc.7', undefined, 'rc.1')).toBe('4.0.1-rc.1')
    expect(nextVendorVersion('4.0.0-rc.7', '4.0.1-rc.1', 'rc.2')).toBe('4.0.1-rc.2')
    expect(nextVendorVersion('4.0.0-rc.7', '4.0.1-rc.1')).toBe('4.0.1')
    expect(nextVendorVersion('4.0.0-rc.7', '4.0.1')).toBe('4.0.2')
  })

  it('reads every member at the last Cordis release tag, not at its own tags', () => {
    const root = mkdtempSync(join(tmpdir(), 'clh-release-vendor-'))
    roots.push(root)
    const git = (...args: string[]) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args])
    const manifest = (directory: string, name: string, version: string) => {
      write(join(root, directory, 'package.json'), `${JSON.stringify({ name, version })}\n`)
    }
    git('init', '-q')
    manifest('vendor/cordis', '@cinlan/cordis', '4.2.0-alpha.1')
    manifest('vendor/cosmokit', '@cinlan/cosmokit', '1.10.0-alpha.1')
    git('add', '-A')
    git('commit', '-q', '-m', 'release')
    // Only the Cordis tag marks the release; cosmokit's own newest tag is older.
    git('tag', 'vendor-cordis-v4.2.0-alpha.1')
    git('tag', 'vendor-cosmokit-v1.8.6-alpha.2')
    manifest('vendor/im/core', '@cinlan/cordis-plugin-im-core', '5.0.0-alpha.0')
    git('add', '-A')
    git('commit', '-q', '-m', 'add im')

    const members = releaseFamily('vendor').members(root)
    const planned = planPerPackage(releaseFamily('vendor'), root, members, 'alpha.2')

    expect(planned.map(entry => [entry.label, entry.to])).toEqual([
      ['vendor/cordis', '4.2.0-alpha.2'],
      ['vendor/cosmokit', '1.10.0-alpha.2'],
      ['vendor/im/core', '5.0.1-alpha.2'],
    ])
  })
})

describe('version precedence', () => {
  it('orders alpha, canary, and release-candidate versions by semver precedence', () => {
    expect(compareVersions('4.0.1-alpha.1', '4.0.1-canary.1')).toBeLessThan(0)
    expect(compareVersions('4.0.1-canary.1', '4.0.1-rc.1')).toBeLessThan(0)
    expect(compareVersions('4.0.1-rc.1', '4.0.1')).toBeLessThan(0)
  })

  it('ranks a release above the prerelease it follows', () => {
    // git --sort=v:refname disagrees, placing 4.0.1-rc.1 above 4.0.1, which is
    // why the newest published version is chosen here rather than by git.
    expect(compareVersions('4.0.1', '4.0.1-rc.1')).toBeGreaterThan(0)
    expect(compareVersions('4.0.1-rc.1', '4.0.1')).toBeLessThan(0)
  })

  it('compares numeric prerelease fields numerically', () => {
    expect(compareVersions('4.0.1-rc.10', '4.0.1-rc.1')).toBeGreaterThan(0)
    expect(compareVersions('4.0.1-rc.2', '4.0.1-rc.10')).toBeLessThan(0)
  })

  it('ranks a numeric field below an alphanumeric one, and a shorter list below a longer', () => {
    expect(compareVersions('4.0.1-1', '4.0.1-alpha')).toBeLessThan(0)
    expect(compareVersions('4.0.1-rc', '4.0.1-rc.1')).toBeLessThan(0)
    expect(compareVersions('4.0.2', '4.0.1')).toBeGreaterThan(0)
    expect(compareVersions('4.0.1-rc.1', '4.0.1-rc.1')).toBe(0)
  })
})

describe('payload change judgement', () => {
  const sourceShipping = member('vendor/cosmokit', '@cinlan/cosmokit', {
    files: ['lib/index.js', 'lib/types/**/*.d.ts', 'src'],
  })
  const buildOutputOnly = member('vendor/cordis', '@cinlan/cordis', {
    files: ['lib/index.js', 'lib/types/**/*.d.ts', 'bin.js'],
  })

  it('counts the manifest and the files npm always publishes', () => {
    expect(reachesPayload(sourceShipping, 'vendor/cosmokit/package.json')).toBe(true)
    expect(reachesPayload(sourceShipping, 'vendor/cosmokit/README.md')).toBe(true)
    expect(reachesPayload(sourceShipping, 'vendor/cosmokit/src/index.ts')).toBe(true)
  })

  it('counts build inputs for a package whose payload is build output', () => {
    // cordis publishes lib/ only, and lib/ is not tracked: without this, a real
    // source change reads as "nothing changed" and the next publish fails on a
    // version whose bytes moved.
    expect(reachesPayload(buildOutputOnly, 'vendor/cordis/src/context.ts')).toBe(true)
    expect(reachesPayload(buildOutputOnly, 'vendor/cordis/tsconfig.json')).toBe(true)
  })

  it('ignores paths no tarball carries', () => {
    expect(reachesPayload(sourceShipping, 'vendor/cosmokit/tests/unit.spec.ts')).toBe(false)
    expect(reachesPayload(sourceShipping, 'vendor/cosmokit/CHANGELOG.md')).toBe(false)
    // The README pattern is deliberately loose: over-reporting a change costs one
    // unnecessary patch bump, while under-reporting fails the next publish on a
    // version whose bytes moved.
    expect(reachesPayload(sourceShipping, 'vendor/cosmokit/README.i18n.yaml')).toBe(true)
    expect(reachesPayload(member('packages/a/library', '@cinlan/clh-library', { files: ['lib/index.js'] }),
      'packages/a/library/tests/library.spec.ts')).toBe(false)
  })
})
