/** Mount source modules through a real profile, patch file, and reload coordinator. */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Context } from '@cinlan/cordis'
import { parseEntryYaml, stringifyEntryYaml } from '@cinlan/cordis-plugin-include'
import type { EntryOptions } from '@cinlan/cordis-plugin-loader'
import Timer from '@cinlan/cordis-plugin-timer'
import { initProfile, mountRootInclude, readProfilePatches, type ProfileContext } from '@cinlan/clh-app-boot'
import Hmr from '@cinlan/clh-hmr'
import ConfigEditor from '@cinlan/clh-config-editor'
import Settings from '../src/index.ts'

/** Attach the profile runtime to an initialized Loader with a source-module importer. */
export async function profileComposition(ctx: Context, home: string, baseFile: string): Promise<string> {
  const dir = join(home, 'profile')
  initProfile(dir, ['test-profile-bundle'])
  const bundle = join(dir, 'node_modules', 'test-profile-bundle')
  await mkdir(bundle, { recursive: true })
  await writeFile(join(home, 'package.json'), '{"name":"test-installation"}\n')
  await writeFile(join(bundle, 'package.json'), JSON.stringify({ name: 'test-profile-bundle', version: '1.0.0', clh: { bundle: { patch: 'cordis.patch.yml' } } }))
  const rows = parseEntryYaml(await readFile(baseFile, 'utf8')) as EntryOptions[]
  for (const row of rows) row.id ??= row.name.replace('@cinlan/clh-', '')
  await writeFile(join(bundle, 'cordis.patch.yml'), stringifyEntryYaml([{ insert: rows }]))
  await writeFile(join(dir, 'cordis.yml'), '[]\n')
  const profile: ProfileContext = {
    name: 'test', startedBundles: ['test-profile-bundle'], dir, patchPath: join(dir, 'cordis.patch.yml'),
    installAnchor: join(home, 'package.json'), cwd: home, home, overlayPaths: [], telemetryDisabledEnv: undefined,
  }
  ctx.provide('profileContext', profile)
  ctx.provide('appReady', { onReady: (listener: () => void) => { listener(); return () => {} } })
  await ctx.plugin(ConfigEditor)
  await ctx.plugin(Settings)
  await mountRootInclude(ctx, join(dir, 'cordis.yml'), readProfilePatches('test', profile))
  await ctx.loader.await()
  await ctx.plugin(Timer)
  await ctx.plugin(Hmr, { root: [], ignored: [], debounce: 0 })
  await ctx.hmr.runExclusive(async () => {})
  return profile.patchPath
}
