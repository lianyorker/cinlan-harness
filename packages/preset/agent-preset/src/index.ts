/** A declarative preset row in an ordinary Cordis composition. */
import { Context, Service } from '@cinlan/cordis'
import { EntryGroup } from '@cinlan/cordis-plugin-loader'
import z from '@cinlan/schemastery'
import type { PresetDefinition } from '@cinlan/clh-agent-preset-registry'
import type {} from '@cinlan/clh-agent-preset-registry'

/** Definition submitted to the preset registry. */
export type Config = PresetDefinition

/** Translations of one display field: string values keyed by language id, with English required. */
const LOCALIZED_TEXT = z.intersect([z.dict(z.string()), z.object({ en: z.string().required() })])

/** Registers child plugin configuration without owning Agents using older revisions. */
export default class AgentPreset {
  static inject = ['agentPresets']
  /** Preserve child expressions until their own plugins activate. */
  static readonly [EntryGroup.key] = true
  static Config: z<Config> = z.object({
    id: z.string().required(),
    // A literal, or translations whose values are strings and whose English
    // entry is present; the registry owns how a surface picks a language.
    name: z.union([z.string(), LOCALIZED_TEXT]),
    description: z.union([z.string(), LOCALIZED_TEXT]),
    builtIn: z.boolean(),
    order: z.number(),
    // Cordis owns individual plugin schemas; the registry validates entry structure.
    plugins: z.array(z.any()).required(),
  }) as z<Config>

  constructor(private readonly ctx: Context, private readonly config: Config) {}

  async* [Service.init]() {
    yield await this.ctx.agentPresets.register(this.config)
  }
}
