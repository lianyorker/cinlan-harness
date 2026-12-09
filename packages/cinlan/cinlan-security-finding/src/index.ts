/**
 * Host service behind the security finding domain: recording one finding
 * against a target of an engagement. The service owns no storage of its own —
 * every record lives in the ledger database `ctx.securityStore` owns — and it
 * registers no tool and no `tools/pre-execute` listener: only the session entry
 * offers the model `security_finding_record`. Findings are read back through
 * the ledger query, so this package exposes no listing of its own.
 *
 * Service package (default-exports the service class).
 *
 * @module @cinlan/clh-cinlan-security-finding
 */

import { Service } from '@cinlan/cordis'
import type { Context } from '@cinlan/cordis'
import type {} from '@cinlan/clh-cinlan-security-store'
import type { FindingRecord } from '@cinlan/clh-cinlan-security-store/types'
import { SecurityFindingError } from './errors.ts'
import { findingArgsError } from './validate.ts'
import type { FindingWrite } from './types.ts'

export type * from './types.ts'

declare module '@cinlan/cordis' {
  interface Context {
    /** Owner of the finding records the ledger holds. */
    securityFinding: CinlanSecurityFinding
  }
}

/**
 * The finding domain's owner. Every recording is validated in the operation
 * that writes, so a caller that bypasses the tool cannot store a finding the
 * tool would refuse.
 */
export class CinlanSecurityFinding extends Service {
  /** The ledger database this service writes. */
  static inject = ['securityStore']

  /**
   * @param ctx - Host context this service registers on.
   */
  constructor(ctx: Context) {
    super(ctx, 'securityFinding')
  }

  /**
   * Record one finding. Findings are never merged: every call adds a row, and
   * the evidence ids are stored without being interpreted.
   * @param input - the engagement, target, title, severity, action class, and the fields the call carries.
   * @returns the stored record.
   * @throws {SecurityFindingError} `SECURITY_FINDING_INVALID_ARGS` for an unusable target, title, severity, or evidence id.
   */
  async recordFinding(input: FindingWrite): Promise<FindingRecord> {
    const invalid = findingArgsError(input)
    if (invalid !== undefined) throw new SecurityFindingError(invalid, 'SECURITY_FINDING_INVALID_ARGS')
    return this.ctx.securityStore.recordFinding({ ...input, createdAt: new Date().toISOString() })
  }
}

export default CinlanSecurityFinding
