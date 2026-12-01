/**
 * Test-only client roster of the assembled viewer page.
 *
 * A served viewer page is the owner's own Web shell with the owner's client plugins; this roster is the
 * subset the viewer page specs need: the wire plugin, the Gateway, remote access, the Session/Workspace controllers,
 * Session status, the menu service, presentation plugins, and the Liveshare `./client` face, which mounts the viewer
 * surfaces when the carrier names a share. Every row is the package's own `/client` face registered as a module-table
 * factory. It must be imported only after {@link prepareViewerRemoteFaces} answered the generated
 * `/remote` faces these plugins import.
 *
 * @module @cinlan/clh-experimental-liveshare/tests/viewer-page-roster
 */

import * as apiGateway from '@cinlan/clh-api-gateway/client'
import * as apiRemoteAccess from '@cinlan/clh-api-remote-access/client'
import * as apiRemotes from '@cinlan/clh-api-remotes/client'
import * as apiSessionController from '@cinlan/clh-api-session-controller/client'
import * as apiWorkspaceController from '@cinlan/clh-api-workspace-controller/client'
import * as clientConnection from '@cinlan/clh-client-connection/client'
import * as clientFileUpload from '@cinlan/clh-client-file-upload/client'
import * as clientLocale from '@cinlan/clh-client-locale/client'
import * as clientModules from '@cinlan/clh-client-modules/client'
import * as clientResources from '@cinlan/clh-client-resources/client'
import * as clientShortcuts from '@cinlan/clh-client-shortcuts/client'
import * as uiAttachment from '@cinlan/clh-client-ui-attachment/client'
import * as uiChat from '@cinlan/clh-client-ui-chat/client'
import * as uiContextMenu from '@cinlan/clh-client-ui-context-menu/client'
import * as uiConversation from '@cinlan/clh-client-ui-conversation/client'
import * as uiDeliverables from '@cinlan/clh-client-ui-deliverables/client'
import * as uiFileDrag from '@cinlan/clh-client-ui-file-drag/client'
import * as uiLayout from '@cinlan/clh-client-ui-layout/client'
import * as uiRenderer from '@cinlan/clh-client-ui-renderer/client'
import * as uiResponsive from '@cinlan/clh-client-ui-responsive/client'
import * as uiSession from '@cinlan/clh-client-ui-session/client'
import * as uiSessionStatus from '@cinlan/clh-client-ui-session-status/client'
import * as uiSettings from '@cinlan/clh-client-ui-settings/client'
import * as uiSidebar from '@cinlan/clh-client-ui-sidebar/client'
import * as uiSidebarRight from '@cinlan/clh-client-ui-sidebar-right/client'
import * as uiTheme from '@cinlan/clh-client-ui-theme/client'
import * as uiTool from '@cinlan/clh-client-ui-tool/client'
import * as uiTrajectory from '@cinlan/clh-client-ui-trajectory/client'
import * as uiWorkspace from '@cinlan/clh-client-ui-workspace/client'
import * as typertRegistry from '@cinlan/clh-typert-registry/client'
import * as liveshare from '../src/client/index.ts'

/** One module-table row: the entry id the Loader creates, and that plugin's client exports. */
export interface ViewerPageRosterRow {
  readonly id: string
  readonly exports: Readonly<Record<string, unknown>>
}

/** Entry id of the module-system bootstrap whose exports the facade hands to the module system. */
export const VIEWER_PAGE_BOOTSTRAP_ID = '@cinlan/clh-client-modules'

/** The viewer page roster; Cordis composes these entries by service injection, so order is irrelevant. */
export const VIEWER_PAGE_ROSTER: readonly ViewerPageRosterRow[] = [
  { id: '@cinlan/clh-typert-registry', exports: typertRegistry },
  { id: '@cinlan/clh-experimental-liveshare', exports: liveshare },
  { id: VIEWER_PAGE_BOOTSTRAP_ID, exports: clientModules },
  { id: '@cinlan/clh-client-connection', exports: clientConnection },
  { id: '@cinlan/clh-api-gateway', exports: apiGateway },
  { id: '@cinlan/clh-api-remote-access', exports: apiRemoteAccess },
  { id: '@cinlan/clh-api-remotes', exports: apiRemotes },
  { id: '@cinlan/clh-api-session-controller', exports: apiSessionController },
  { id: '@cinlan/clh-api-workspace-controller', exports: apiWorkspaceController },
  { id: '@cinlan/clh-client-file-upload', exports: clientFileUpload },
  { id: '@cinlan/clh-client-locale', exports: clientLocale },
  { id: '@cinlan/clh-client-resources', exports: clientResources },
  { id: '@cinlan/clh-client-shortcuts', exports: clientShortcuts },
  { id: '@cinlan/clh-client-ui-renderer', exports: uiRenderer },
  { id: '@cinlan/clh-client-ui-theme', exports: uiTheme },
  { id: '@cinlan/clh-client-ui-settings', exports: uiSettings },
  { id: '@cinlan/clh-client-ui-layout', exports: uiLayout },
  { id: '@cinlan/clh-client-ui-responsive', exports: uiResponsive },
  { id: '@cinlan/clh-client-ui-session', exports: uiSession },
  { id: '@cinlan/clh-client-ui-session-status', exports: uiSessionStatus },
  { id: '@cinlan/clh-client-ui-sidebar', exports: uiSidebar },
  { id: '@cinlan/clh-client-ui-conversation', exports: uiConversation },
  { id: '@cinlan/clh-client-ui-chat', exports: uiChat },
  { id: '@cinlan/clh-client-ui-context-menu', exports: uiContextMenu },
  { id: '@cinlan/clh-client-ui-tool', exports: uiTool },
  { id: '@cinlan/clh-client-ui-attachment', exports: uiAttachment },
  { id: '@cinlan/clh-client-ui-file-drag', exports: uiFileDrag },
  { id: '@cinlan/clh-client-ui-sidebar-right', exports: uiSidebarRight },
  { id: '@cinlan/clh-client-ui-trajectory', exports: uiTrajectory },
  { id: '@cinlan/clh-client-ui-deliverables', exports: uiDeliverables },
  { id: '@cinlan/clh-client-ui-workspace', exports: uiWorkspace },
]
