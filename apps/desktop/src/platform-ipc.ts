/** Shared names for the desktop Platform bridge. */
/** Private desktop channels; the Platform renderer receives bootstrap and locale updates. */
export const PLATFORM_IPC = {
  bootstrap: 'clh-platform:bootstrap',
  localeChanged: 'clh-platform:locale-changed',
  open: 'clh-platform:open',
  bounds: 'clh-platform:bounds',
  close: 'clh-platform:close',
} as const

/** Resolved Platform language; Desktop resolves the system preference before sending it. */
export type PlatformLocale = 'en_US' | 'zh_CN'
