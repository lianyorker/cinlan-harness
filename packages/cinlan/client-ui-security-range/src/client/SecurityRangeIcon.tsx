/** The sidebar's Security research entry icon; the sidebar owns the button, label, and selected state around it. */

import type { ReactNode } from 'react'
import { IconShieldOutlineRegular } from '@cinlan/clh-client-ui-primitives/client'
import type { PropsRuntime } from '@cinlan/clh-client-ui-slots/client'
import type {} from '@cinlan/clh-client-ui-sidebar/client'

/**
 * Render the security research glyph at the size the sidebar asks for.
 * @param props - the sidebar's icon share: the requested edge and whether the panel is selected.
 * @returns the icon element.
 */
export function SecurityRangeIcon({ size }: PropsRuntime<'sidebar.panellist'>): ReactNode {
  return <IconShieldOutlineRegular size={size} />
}
