/**
 * The one owner of the engagement the security research panel and its
 * right-column pages read. The selection outlives a remount of either surface,
 * so it lives in the apply world: every registration hands its bare source to
 * its `hooks` compartment, and the page writes it only through the callbacks
 * the owner publishes. The main panel registers into a root-scope slot and the
 * right-column pages into a session-scope one, and one declared store handle
 * cannot span two scopes, so this source is the channel that carries the
 * selection across them.
 */

import { createSnapshotStore, type ObservableSnapshot } from '@cinlan/clh-client-store'

/** The engagement every security research surface currently reads. */
export interface EngagementSelection {
  /** Id of the selected engagement; absent until a listing names one. */
  readonly engagementId: string | undefined
}

/** The selection's owner: its bare source plus the complete write set. */
export interface EngagementSelectionOwner {
  /** Bare source the registrations hand to their `hooks` compartment; components never receive it. */
  readonly source: ObservableSnapshot<EngagementSelection>
  /** Record the engagement the operator picked. */
  readonly select: (engagementId: string) => void
  /**
   * Settle the selection against the ids a fresh listing holds: the current
   * engagement stays while the listing still holds it, otherwise the listing's
   * first id takes over, and an empty listing clears the selection.
   * @param availableIds - the listed engagement ids, newest first.
   */
  readonly settle: (availableIds: readonly string[]) => void
}

/**
 * Create one selection owner for the calling plugin fiber.
 * @returns the owner: its source and the two writes the page performs.
 */
export function createEngagementSelection(): EngagementSelectionOwner {
  const store = createSnapshotStore<EngagementSelection>({ engagementId: undefined })
  const write = (engagementId: string | undefined): void => {
    if (store.getSnapshot().engagementId !== engagementId) store.set({ engagementId })
  }
  return {
    source: store,
    select: (engagementId) => { write(engagementId) },
    settle: (availableIds) => {
      const current = store.getSnapshot().engagementId
      write(current !== undefined && availableIds.includes(current) ? current : availableIds[0])
    },
  }
}
