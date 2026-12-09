/**
 * The one owner of the request that opens the authorization dialog. The
 * configuration checkup card and the authorization-scope card are separate
 * slots with separate registrations, so the request lives in the apply world
 * and reaches both through the registration: the checkup card writes it
 * through the owner's callback, and the authorization-scope card reads the
 * bare source through its `hooks` compartment and opens the dialog on a new
 * request.
 */

import { createSnapshotStore, type ObservableSnapshot } from '@cinlan/clh-client-store'

/** The request the checkup card raises for the authorization dialog. */
export interface GrantDialogRequest {
  /** How many requests were raised; a value the dialog has not seen is a new request. */
  readonly sequence: number
}

/** The request's owner: its bare source plus the one write. */
export interface GrantDialogRequestOwner {
  /** Bare source the authorization-scope card's registration hands to its `hooks` compartment; components never receive it. */
  readonly source: ObservableSnapshot<GrantDialogRequest>
  /** Raise one request for the authorization dialog. */
  readonly request: () => void
}

/**
 * Create one request owner for the calling plugin fiber.
 * @returns the owner: its source and the write the checkup card performs.
 */
export function createGrantDialogRequest(): GrantDialogRequestOwner {
  const store = createSnapshotStore<GrantDialogRequest>({ sequence: 0 })
  return {
    source: store,
    request: () => { store.set({ sequence: store.getSnapshot().sequence + 1 }) },
  }
}
