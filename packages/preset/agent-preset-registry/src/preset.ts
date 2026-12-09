import type { Volatile } from '@cinlan/cordis'
import type { LocalizedText } from '@cinlan/clh-package-manifest'
/** Public preset roster and selection configuration. */
/** One declared preset and its current activation failure, if any. */
export interface AgentPreset {
  readonly id: string
  /** Display name the preset published, in one language or as translations. */
  readonly name?: LocalizedText
  /** One sentence on what this preset is for, in one language or as translations. */
  readonly description?: LocalizedText
  /** Whether the installation ships this preset. */
  readonly builtIn?: boolean
  readonly order?: number
  readonly broken?: string
}

/** Registry selection policy. */
export interface Config {
  /** Deployment default when the caller omits a preset. Without one, such a caller fails. */
  default?: string
  /** User-selected default; edited through Settings. */
  selectedDefault: Volatile<string | undefined>
}
