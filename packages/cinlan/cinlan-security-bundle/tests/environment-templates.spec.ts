/**
 * The environment templates this bundle ships stay usable: every grant template
 * passes the grant store's own validation under the file name it is stored
 * under, every backend a grant names is declared by one of the patch fragments,
 * every fragment overrides a row the bundle itself inserts, the tool catalog
 * rows carry the probe vocabulary the toolchain requires, and no template is
 * listed as a bundle patch layer, so enabling one is always a deployment's own
 * choice. The bundle's own patch declares the execution host and the tool a new
 * machine needs for its first run.
 */
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { load } from 'js-yaml'
import { describe, expect, it } from 'vitest'
import { applyEntryPatches, type PatchOptions } from '@cinlan/cordis-plugin-include'
import { validateGrant } from '@cinlan/clh-cinlan-security-scope/src/grants.ts'

/** Directory of the shipped environment templates. */
const environments = join(dirname(fileURLToPath(import.meta.url)), '..', 'presets', 'environments')

/** Directory of the shipped grant templates. */
const grants = join(environments, 'grants')

/** The bundle package root, which declares the patch layers every profile stacks. */
const bundleRoot = join(dirname(fileURLToPath(import.meta.url)), '..')

/** The four action classes a grant and a tool declaration may name. */
const ACTIONS = ['recon', 'scan', 'exploit', 'lateral']

/** The grant templates, validated under the id their file name states. */
async function grantTemplates(): Promise<readonly { file: string; grant: { id: string; backends?: readonly string[] } }[]> {
  const files = (await readdir(grants)).filter(name => name.endsWith('.json')).sort()
  const templates = []
  for (const file of files) {
    const id = file.slice(0, -'.json'.length)
    const parsed: unknown = JSON.parse(await readFile(join(grants, file), 'utf8'))
    const read = validateGrant(parsed, id)
    if (!read.ok) expect.fail(`${file}: ${read.reason}`)
    templates.push({ file, grant: read.grant })
  }
  return templates
}

/** The patch fragments, by file name. */
async function patchFragments(): Promise<readonly { file: string; text: string }[]> {
  const files = (await readdir(environments)).filter(name => name.endsWith('.patch.yml')).sort()
  const fragments = []
  for (const file of files) {
    fragments.push({ file, text: await readFile(join(environments, file), 'utf8') })
  }
  return fragments
}

describe('environment grant templates', () => {
  it('validates every template against the file name it is stored under', async () => {
    const templates = await grantTemplates()
    expect(templates.length).toBeGreaterThan(0)
    for (const template of templates) {
      expect(template.grant.id, template.file).toBe(template.file.slice(0, -'.json'.length))
    }
  })

  it('names at least one execution backend, because the execution tool refuses a grant without one', async () => {
    for (const template of await grantTemplates()) {
      expect(template.grant.backends?.length ?? 0, template.file).toBeGreaterThan(0)
    }
  })

  it('names only backends the patch fragments declare', async () => {
    const fragments = await patchFragments()
    const declared = fragments.map(fragment => fragment.text).join('\n')
    for (const template of await grantTemplates()) {
      for (const backend of template.grant.backends ?? []) {
        expect(declared, `${template.file} names backend ${backend}`).toContain(`id: ${backend}`)
      }
    }
  })
})

describe('environment patch fragments', () => {
  it('overrides only rows the bundle itself inserts and inserts no row of its own', async () => {
    const bundle = await readFile(join(bundleRoot, 'cordis.patch.yml'), 'utf8')
    const fragments = await patchFragments()
    expect(fragments.length).toBeGreaterThan(0)
    for (const fragment of fragments) {
      const ids = [...fragment.text.matchAll(/^- id: (\S+)$/gm)].map(match => match[1] ?? '')
      expect(ids.length, fragment.file).toBeGreaterThan(0)
      for (const id of ids) {
        expect(bundle, `${fragment.file} overrides ${id}`).toContain(`- id: ${id}\n`)
      }
      expect(fragment.text, fragment.file).not.toMatch(/^\s*insert:/m)
    }
  })

  it('stays out of the bundle patch layers, so no existing deployment changes', async () => {
    const manifest = JSON.parse(await readFile(join(bundleRoot, 'package.json'), 'utf8')) as {
      clh?: { bundle?: { patch?: readonly string[] } }
    }
    const patch = manifest.clh?.bundle?.patch ?? []
    for (const fragment of await patchFragments()) {
      expect(patch.some(entry => entry.includes(fragment.file)), fragment.file).toBe(false)
    }
  })
})

/** The fields of one row the bundle patch inserts that the factory configuration states. */
interface BundleRow {
  readonly id: string
  readonly config?: {
    readonly authorization?: string
    readonly backends?: { readonly id: string; readonly kind: string }[]
    readonly tools?: { readonly name: string; readonly probeArgv: readonly string[] }[]
  }
}

/**
 * One row the bundle patch inserts.
 * @param id - the row id to read.
 * @returns the row, or undefined when the patch inserts no such id.
 */
async function bundleRow(id: string): Promise<BundleRow | undefined> {
  // The patch is a list of operations; the rows it adds sit in its one `insert` operation.
  const patch = load(await readFile(join(bundleRoot, 'cordis.patch.yml'), 'utf8')) as { insert?: BundleRow[] }[]
  return patch.flatMap(operation => operation.insert ?? []).find(row => row.id === id)
}

describe('factory configuration', () => {
  it('declares one execution host on this machine, so a profile that mounts nothing else can run a command', async () => {
    const row = await bundleRow('cinlan-security-backend')
    expect(row?.config?.backends).toEqual([{ id: 'local-lab', kind: 'local', label: 'local-lab' }])
  })

  it('declares only the tools a supported platform ships by default, so the toolchain check is ready on a clean machine', async () => {
    const tools = (await bundleRow('cinlan-security-toolkit'))?.config?.tools ?? []
    expect(tools.map(tool => tool.name)).toEqual(['curl'])
    for (const tool of tools) expect(tool.probeArgv).toContain('{locator}')
  })

  it('lets a profile patch replace the whole config of a row it names, so an existing tool list is neither lost nor merged with the factory one', async () => {
    // The layers stack in order: the bundle patch inserts the rows, then the profile's own patch targets one of them.
    const bundle = load(await readFile(join(bundleRoot, 'cordis.patch.yml'), 'utf8')) as PatchOptions[]
    const profile: PatchOptions[] = [{
      id: 'cinlan-security-toolkit',
      config: { tools: [{ name: 'python', probeArgv: ['{locator}', 'python'], requiredFor: ['recon'] }] },
    }]
    const { data } = applyEntryPatches([], [...bundle, ...profile])

    expect(data.find(entry => entry.id === 'cinlan-security-toolkit')?.config).toEqual(profile[0]?.config)
    // A row the profile does not name keeps the configuration the bundle declares.
    expect(data.find(entry => entry.id === 'cinlan-security-backend')?.config)
      .toEqual({ backends: [{ id: 'local-lab', kind: 'local', label: 'local-lab' }] })
  })

  it('leaves the grant store optional: the scope row it inserts sets no strict authorization', async () => {
    const row = await bundleRow('cinlan-security-scope')
    expect(row?.config?.authorization).not.toBe('strict')
  })
})

describe('environment tool catalog', () => {
  it('declares a probe command with the locator placeholder for every listed tool', async () => {
    const rows = (await readFile(join(environments, 'tool-catalog.md'), 'utf8'))
      .split('\n')
      .filter(line => line.startsWith('| ') && !line.startsWith('| name ') && !line.startsWith('|---'))
      .map(line => line.split('|').slice(1, -1).map(cell => cell.trim()))
    expect(rows.length).toBeGreaterThanOrEqual(10)
    const names = rows.map(row => row[0] ?? '')
    expect(new Set(names).size).toBe(names.length)
    for (const row of rows) {
      const [name, probe, , requiredFor] = row
      expect(probe, name).toContain('{locator}')
      if (requiredFor !== undefined && requiredFor !== '无') {
        for (const action of requiredFor.split(',').map(part => part.trim())) {
          expect(ACTIONS, `${name} requires ${action}`).toContain(action)
        }
      }
    }
  })
})
