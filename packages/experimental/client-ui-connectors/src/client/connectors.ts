/** The official connectors the Connectors tab offers, in display order. */

/** Dictionary prefix of one connector's title and description: its package name without the scope prefix. */
export type ConnectorId = 'feishu' | 'wecom' | 'dingtalk' | 'tencent-meeting' | 'notion' | 'tencent-docs' | 'linear'

/** One official connector bundle. */
export interface Connector {
  /** Dictionary prefix of its title and description. */
  readonly id: ConnectorId
  /** npm package name of its bundle, released with CLH at the same version. */
  readonly packageName: string
}

/** Every official connector, in display order. */
export const CONNECTORS: readonly Connector[] = [
  { id: 'feishu', packageName: '@cinlan/clh-feishu' },
  { id: 'wecom', packageName: '@cinlan/clh-wecom' },
  { id: 'dingtalk', packageName: '@cinlan/clh-dingtalk' },
  { id: 'tencent-meeting', packageName: '@cinlan/clh-tencent-meeting' },
  { id: 'notion', packageName: '@cinlan/clh-notion' },
  { id: 'tencent-docs', packageName: '@cinlan/clh-tencent-docs' },
  { id: 'linear', packageName: '@cinlan/clh-linear' },
]
