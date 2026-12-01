/** Wire types for the active Cinlan plugin package inventory. */

/** One active plugin package, with its version when available. */
export interface DeepSeekPluginPackageIdentity {
  readonly name: string
  readonly version?: string
}

/** Versioned full package inventory carried by each official Cinlan request. */
export interface DeepSeekPluginPackageInventoryExtension {
  readonly version: 1
  readonly packages: readonly DeepSeekPluginPackageIdentity[]
}

declare module '@cinlan/clh-cinlan-llm-api-extensions/types' {
  interface DeepSeekLlmApiExtensionMap {
    clh_plugin_packages: DeepSeekPluginPackageInventoryExtension
  }
}
