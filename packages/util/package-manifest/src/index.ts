/**
 * Public package manifest and plugin display types, with no runtime exports.
 * @module @cinlan/clh-package-manifest
 */

export type {
  ClientModuleStylesheetDescriptor,
  ClientModuleStyleContext,
  ClientModuleMeta,
  ClientModuleMetaFactory,
  ClientAsyncRequireOptions,
  ClientBundleRequire,
  ClientModuleFactory,
  ClhClientModuleManifest,
} from './client-module.ts'

export type {
  ClhBundleManifest,
  ClhClientManifest,
  ClhEnginesManifest,
  ClhManifest,
  ClhPackageManifest,
  ClhProfileManifest,
  LocalizedText,
  PluginLocalizedMeta,
} from './types.ts'
