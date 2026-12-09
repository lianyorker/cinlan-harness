/**
 * Row boundary of the ledger tables: every row a statement returns is checked
 * against the columns its table declares, and every JSON column is parsed and
 * validated here, so no caller ever receives a value the database did not hold.
 * @module @cinlan/clh-cinlan-security-store/src/records
 */

import { evidenceId } from './evidence-hash.ts'
import { SecurityStoreError } from './errors.ts'
import type {
  AssetRecord, EngagementRecord, EvidenceConfidence, EvidenceRecord, EvidenceSource, EvidenceStatus,
  EvidenceVerdict, EvidenceVerificationRecord, FindingRecord, HumanOpsecDeduction, HumanScoreRecord, PocKind, PocRecord,
  PocUseOutcome, PocUseRecord, ResidualSeverity, ResidualStatus, ResidualUnknownRecord, ScoreConfirm, ScoreDedupScope,
  ScoreHitRecord, ScoreHitStatus, ScorePointRecord,
} from './types.ts'

/**
 * Read one required text column.
 * @param row - the row a statement returned.
 * @param column - the column to read.
 * @returns the column's text.
 * @throws {SecurityStoreError} `SECURITY_STORE_CORRUPT` when the column is not text.
 */
function text(row: Record<string, unknown>, column: string): string {
  const value = row[column]
  if (typeof value !== 'string') {
    throw new SecurityStoreError(`Security ledger row column "${column}" is not text`, 'SECURITY_STORE_CORRUPT')
  }
  return value
}

/**
 * Read one nullable text column.
 * @param row - the row a statement returned.
 * @param column - the column to read.
 * @returns the column's text, or undefined when it is NULL.
 * @throws {SecurityStoreError} `SECURITY_STORE_CORRUPT` when the column holds neither text nor NULL.
 */
function optionalText(row: Record<string, unknown>, column: string): string | undefined {
  const value = row[column]
  if (value === null || value === undefined) return undefined
  if (typeof value !== 'string') {
    throw new SecurityStoreError(`Security ledger row column "${column}" is neither text nor NULL`, 'SECURITY_STORE_CORRUPT')
  }
  return value
}

/**
 * Read one JSON array-of-strings column.
 * @param row - the row a statement returned.
 * @param column - the column to read.
 * @returns the array the column holds; an absent column holds an empty array.
 * @throws {SecurityStoreError} `SECURITY_STORE_CORRUPT` when the column is not a JSON array of strings.
 */
function stringArray(row: Record<string, unknown>, column: string): readonly string[] {
  const value = row[column]
  if (value === null || value === undefined) return []
  if (typeof value !== 'string') {
    throw new SecurityStoreError(`Security ledger row column "${column}" is neither JSON text nor NULL`, 'SECURITY_STORE_CORRUPT')
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch (_notJson) {
    throw new SecurityStoreError(`Security ledger row column "${column}" is not valid JSON`, 'SECURITY_STORE_CORRUPT')
  }
  if (!Array.isArray(parsed)) {
    throw new SecurityStoreError(`Security ledger row column "${column}" is not a JSON array of strings`, 'SECURITY_STORE_CORRUPT')
  }
  const entries: string[] = []
  for (const entry of parsed) {
    if (typeof entry !== 'string') {
      throw new SecurityStoreError(`Security ledger row column "${column}" is not a JSON array of strings`, 'SECURITY_STORE_CORRUPT')
    }
    entries.push(entry)
  }
  return entries
}

/** The confidence levels an evidence row may carry. */
export const EVIDENCE_CONFIDENCES = ['claimed', 'observed', 'derived', 'inferred'] as const satisfies readonly EvidenceConfidence[]

/** The sources an evidence row may declare. */
export const EVIDENCE_SOURCES = ['tool-output', 'db-record', 'subagent-report', 'operator-note', 'inference'] as const satisfies readonly EvidenceSource[]

/** The audit states an evidence row may carry. */
export const EVIDENCE_STATUSES = ['active', 'contradicted'] as const satisfies readonly EvidenceStatus[]

/** The verdicts a verification row may carry. */
export const EVIDENCE_VERDICTS = ['confirm', 'contradict'] as const satisfies readonly EvidenceVerdict[]

/** The dedup scopes a score point may declare. */
export const SCORE_DEDUP_SCOPES = ['service', 'system', 'target', 'none'] as const satisfies readonly ScoreDedupScope[]

/** The audit states a score hit may carry. */
export const SCORE_HIT_STATUSES = ['active', 'revoked'] as const satisfies readonly ScoreHitStatus[]

/** The lifecycle states a residual unknown may carry. */
export const RESIDUAL_STATUSES = ['open', 'investigating', 'blocked', 'contradicted', 'resolved', 'withdrawn'] as const satisfies readonly ResidualStatus[]

/** The severities a residual unknown may declare. */
export const RESIDUAL_SEVERITIES = ['low', 'medium', 'high', 'critical'] as const satisfies readonly ResidualSeverity[]

/** The kinds a POC record may carry. */
export const POC_KINDS = ['poc', 'exp', 'template'] as const satisfies readonly PocKind[]

/** The outcomes a POC backfill may record. */
export const POC_USE_OUTCOMES = ['worked', 'failed', 'partial'] as const satisfies readonly PocUseOutcome[]

/**
 * Longest title one POC record may carry, in characters. A ledger invariant of
 * this schema, not a deployment choice: the title is a listing label, and a
 * longer one is a body that belongs in `body`.
 */
export const POC_TITLE_MAX_LENGTH = 512

/**
 * Longest fingerprint one POC record may bind to, in characters. A ledger
 * invariant of this schema: the fingerprint is an exact-match key, so a value
 * beyond this length is not a key a caller can match.
 */
export const POC_FINGERPRINT_MAX_LENGTH = 512

/** Most tags one POC record may carry. A ledger invariant of this schema. */
export const POC_TAGS_MAX = 32

/**
 * Read one column whose text must be one of a closed set.
 * @param row - the row a statement returned.
 * @param column - the column to read.
 * @param allowed - the values the column may hold.
 * @returns the column's text.
 * @throws {SecurityStoreError} `SECURITY_STORE_CORRUPT` when the column holds a value outside the set.
 */
function enumerated<T extends string>(row: Record<string, unknown>, column: string, allowed: readonly T[]): T {
  const value = text(row, column)
  const found = allowed.find(candidate => candidate === value)
  if (found === undefined) {
    throw new SecurityStoreError(`Security ledger row column "${column}" holds "${value}", which is not one of ${allowed.join(', ')}`, 'SECURITY_STORE_CORRUPT')
  }
  return found
}

/**
 * Serialize one JSON array column.
 * @param values - the entries to store; an absent list stores NULL.
 * @returns the JSON text, or null.
 */
export function toJsonArray(values: readonly string[] | undefined): string | null {
  return values === undefined ? null : JSON.stringify([...values])
}

/**
 * Read one required whole-number column.
 * @param row - the row a statement returned.
 * @param column - the column to read.
 * @returns the column's whole number.
 * @throws {SecurityStoreError} `SECURITY_STORE_CORRUPT` when the column is not a whole number.
 */
function integer(row: Record<string, unknown>, column: string): number {
  const value = row[column]
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new SecurityStoreError(`Security ledger row column "${column}" is not a whole number`, 'SECURITY_STORE_CORRUPT')
  }
  return value
}

/**
 * Read one column that stores a boolean as 0 or 1.
 * @param row - the row a statement returned.
 * @param column - the column to read.
 * @returns the column's boolean.
 * @throws {SecurityStoreError} `SECURITY_STORE_CORRUPT` when the column holds neither 0 nor 1.
 */
function flag(row: Record<string, unknown>, column: string): boolean {
  const value = row[column]
  if (value !== 0 && value !== 1) {
    throw new SecurityStoreError(`Security ledger row column "${column}" is neither 0 nor 1`, 'SECURITY_STORE_CORRUPT')
  }
  return value === 1
}

/**
 * Read one JSON array-of-positive-whole-numbers column.
 * @param row - the row a statement returned.
 * @param column - the column to read.
 * @returns the numbers the column holds, in their stored order.
 * @throws {SecurityStoreError} `SECURITY_STORE_CORRUPT` when the column is not a JSON array of positive whole numbers.
 */
function tierArray(row: Record<string, unknown>, column: string): readonly number[] {
  const value = row[column]
  if (typeof value !== 'string') {
    throw new SecurityStoreError(`Security ledger row column "${column}" is not JSON text`, 'SECURITY_STORE_CORRUPT')
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch (_notJson) {
    throw new SecurityStoreError(`Security ledger row column "${column}" is not valid JSON`, 'SECURITY_STORE_CORRUPT')
  }
  if (!Array.isArray(parsed) || parsed.length === 0 || parsed.some(entry => typeof entry !== 'number' || !Number.isInteger(entry) || entry < 1)) {
    throw new SecurityStoreError(`Security ledger row column "${column}" is not a JSON array of positive whole numbers`, 'SECURITY_STORE_CORRUPT')
  }
  return parsed as number[]
}

/**
 * Read one nullable JSON object column holding a score point's acceptance wording.
 * @param row - the row a statement returned.
 * @param column - the column to read.
 * @returns the wording the column holds, or undefined when it is NULL.
 * @throws {SecurityStoreError} `SECURITY_STORE_CORRUPT` when the column holds something else.
 */
function scoreConfirmFromRow(row: Record<string, unknown>, column: string): ScoreConfirm | undefined {
  const value = row[column]
  if (value === null || value === undefined) return undefined
  if (typeof value !== 'string') {
    throw new SecurityStoreError(`Security ledger row column "${column}" is neither JSON text nor NULL`, 'SECURITY_STORE_CORRUPT')
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch (_notJson) {
    throw new SecurityStoreError(`Security ledger row column "${column}" is not valid JSON`, 'SECURITY_STORE_CORRUPT')
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new SecurityStoreError(`Security ledger row column "${column}" is not a JSON object`, 'SECURITY_STORE_CORRUPT')
  }
  const record = parsed as Record<string, unknown>
  const read = (member: 'need' | 'proof' | 'replay' | 'script'): string => {
    const entry = record[member]
    if (typeof entry !== 'string') {
      throw new SecurityStoreError(`Security ledger row column "${column}" has no text member "${member}"`, 'SECURITY_STORE_CORRUPT')
    }
    return entry
  }
  return { need: read('need'), proof: read('proof'), replay: read('replay'), script: read('script') }
}

/**
 * Convert one `score_point` row.
 * @param row - the row a statement returned.
 * @returns the record the row holds.
 * @throws {SecurityStoreError} `SECURITY_STORE_CORRUPT` when a column holds a value its table does not declare.
 */
export function scorePointFromRow(row: unknown): ScorePointRecord {
  const record = row as Record<string, unknown>
  const groupName = optionalText(record, 'group_name')
  const confirmText = scoreConfirmFromRow(record, 'confirm')
  return {
    ruleCode: text(record, 'rule_code'),
    name: text(record, 'name'),
    tiers: tierArray(record, 'tiers'),
    cap: integer(record, 'cap'),
    dedupScope: enumerated<ScoreDedupScope>(record, 'dedup_scope', SCORE_DEDUP_SCOPES),
    enabled: flag(record, 'enabled'),
    builtin: flag(record, 'builtin'),
    updatedAt: text(record, 'updated_at'),
    ...groupName === undefined ? {} : { groupName },
    ...confirmText === undefined ? {} : { confirm: confirmText },
  }
}

/**
 * Convert one `score_hit` row.
 * @param row - the row a statement returned.
 * @returns the record the row holds.
 * @throws {SecurityStoreError} `SECURITY_STORE_CORRUPT` when a column holds a value its table does not declare.
 */
export function scoreHitFromRow(row: unknown): ScoreHitRecord {
  const record = row as Record<string, unknown>
  const assetId = optionalText(record, 'asset_id')
  const serviceKey = optionalText(record, 'service_key')
  const systemName = optionalText(record, 'system_name')
  const dataScale = optionalText(record, 'data_scale')
  const proof = optionalText(record, 'proof')
  const replay = optionalText(record, 'replay')
  const script = optionalText(record, 'script')
  const notes = optionalText(record, 'notes')
  const grantId = optionalText(record, 'grant_id')
  return {
    id: text(record, 'id'),
    engagementId: text(record, 'engagement_id'),
    ruleCode: text(record, 'rule_code'),
    points: integer(record, 'points'),
    quantity: integer(record, 'quantity'),
    target: text(record, 'target'),
    ipv6: flag(record, 'ipv6'),
    selfCreated: flag(record, 'self_created'),
    status: enumerated<ScoreHitStatus>(record, 'status', SCORE_HIT_STATUSES),
    evIds: stringArray(record, 'ev_ids'),
    createdAt: text(record, 'created_at'),
    updatedAt: text(record, 'updated_at'),
    ...assetId === undefined ? {} : { assetId },
    ...serviceKey === undefined ? {} : { serviceKey },
    ...systemName === undefined ? {} : { systemName },
    ...dataScale === undefined ? {} : { dataScale },
    ...proof === undefined ? {} : { proof },
    ...replay === undefined ? {} : { replay },
    ...script === undefined ? {} : { script },
    ...notes === undefined ? {} : { notes },
    ...grantId === undefined ? {} : { grantId },
  }
}

/**
 * Convert one `human_score` row.
 * @param row - the row a statement returned.
 * @returns the record the row holds.
 * @throws {SecurityStoreError} `SECURITY_STORE_CORRUPT` when a column holds a value its table does not declare.
 */
export function humanScoreFromRow(row: unknown): HumanScoreRecord {
  const record = row as Record<string, unknown>
  const notes = optionalText(record, 'notes')
  return {
    engagementId: text(record, 'engagement_id'),
    r: integer(record, 'r'),
    s: integer(record, 's'),
    e: integer(record, 'e'),
    p: integer(record, 'p'),
    o: integer(record, 'o'),
    opsec: opsecArray(record, 'opsec'),
    total: integer(record, 'total'),
    recordedAt: text(record, 'recorded_at'),
    ...notes === undefined ? {} : { notes },
  }
}

/**
 * Read one nullable JSON column holding the applied OPSEC deductions.
 * @param row - the row a statement returned.
 * @param column - the column to read.
 * @returns the deductions the column holds; an absent column holds none.
 * @throws {SecurityStoreError} `SECURITY_STORE_CORRUPT` when the column is not a JSON array of `{ code, points }` objects.
 */
function opsecArray(row: Record<string, unknown>, column: string): readonly HumanOpsecDeduction[] {
  const value = row[column]
  if (value === null || value === undefined) return []
  if (typeof value !== 'string') {
    throw new SecurityStoreError(`Security ledger row column "${column}" is neither JSON text nor NULL`, 'SECURITY_STORE_CORRUPT')
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch (_notJson) {
    throw new SecurityStoreError(`Security ledger row column "${column}" is not valid JSON`, 'SECURITY_STORE_CORRUPT')
  }
  if (!Array.isArray(parsed)) {
    throw new SecurityStoreError(`Security ledger row column "${column}" is not a JSON array of deductions`, 'SECURITY_STORE_CORRUPT')
  }
  const deductions: HumanOpsecDeduction[] = []
  for (const entry of parsed) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new SecurityStoreError(`Security ledger row column "${column}" is not a JSON array of deductions`, 'SECURITY_STORE_CORRUPT')
    }
    const deduction = entry as Record<string, unknown>
    const code = deduction['code']
    const points = deduction['points']
    if (typeof code !== 'string' || typeof points !== 'number' || !Number.isInteger(points)) {
      throw new SecurityStoreError(`Security ledger row column "${column}" holds a deduction without a text code and whole points`, 'SECURITY_STORE_CORRUPT')
    }
    deductions.push({ code, points })
  }
  return deductions
}

/**
 * Convert one `engagement` row.
 * @param row - the row a statement returned.
 * @returns the record the row holds.
 */
export function engagementFromRow(row: unknown): EngagementRecord {
  const record = row as Record<string, unknown>
  const scope = optionalText(record, 'scope')
  return {
    id: text(record, 'id'),
    name: text(record, 'name'),
    status: text(record, 'status'),
    createdAt: text(record, 'created_at'),
    updatedAt: text(record, 'updated_at'),
    ...scope === undefined ? {} : { scope },
  }
}

/**
 * Convert one `asset` row.
 * @param row - the row a statement returned.
 * @returns the record the row holds.
 */
export function assetFromRow(row: unknown): AssetRecord {
  const record = row as Record<string, unknown>
  const fingerprint = optionalText(record, 'fingerprint')
  const priority = optionalText(record, 'priority')
  const status = optionalText(record, 'status')
  const notes = optionalText(record, 'notes')
  const grantId = optionalText(record, 'grant_id')
  return {
    id: text(record, 'id'),
    engagementId: text(record, 'engagement_id'),
    target: text(record, 'target'),
    kind: text(record, 'kind'),
    ports: stringArray(record, 'ports'),
    firstSeen: text(record, 'first_seen'),
    lastSeen: text(record, 'last_seen'),
    ...fingerprint === undefined ? {} : { fingerprint },
    ...priority === undefined ? {} : { priority },
    ...status === undefined ? {} : { status },
    ...notes === undefined ? {} : { notes },
    ...grantId === undefined ? {} : { grantId },
  }
}

/**
 * Convert one `finding` row.
 * @param row - the row a statement returned.
 * @returns the record the row holds.
 */
export function findingFromRow(row: unknown): FindingRecord {
  const record = row as Record<string, unknown>
  const status = optionalText(record, 'status')
  const notes = optionalText(record, 'notes')
  const grantId = optionalText(record, 'grant_id')
  return {
    id: text(record, 'id'),
    engagementId: text(record, 'engagement_id'),
    target: text(record, 'target'),
    title: text(record, 'title'),
    severity: text(record, 'severity'),
    action: text(record, 'action'),
    evidenceRefs: stringArray(record, 'evidence_refs'),
    createdAt: text(record, 'created_at'),
    updatedAt: text(record, 'updated_at'),
    ...status === undefined ? {} : { status },
    ...notes === undefined ? {} : { notes },
    ...grantId === undefined ? {} : { grantId },
  }
}

/**
 * Convert one `evidence` row, after proving the stored content still hashes to
 * the row's own id; a row that fails this check is never returned
 * (`docs/skills/research/dsh-purge/lib/redteam/evidence-ledger.mjs:482-485`).
 * @param row - the row a statement returned.
 * @returns the record the row holds.
 * @throws {SecurityStoreError} `SECURITY_STORE_EVIDENCE_INTEGRITY` when the row's semantic fields no longer hash
 * to its id, and `SECURITY_STORE_CORRUPT` when a column holds a value its table does not declare.
 */
export function evidenceFromRow(row: unknown): EvidenceRecord {
  const record = row as Record<string, unknown>
  const authority = optionalText(record, 'authority')
  const limitations = optionalText(record, 'limitations')
  const supportingEvIds = stringArray(record, 'supporting_ev_ids')
  const verifiedResult = optionalText(record, 'verified_result')
  const grantId = optionalText(record, 'grant_id')
  const id = text(record, 'id')
  const operation = text(record, 'operation')
  const parameters = text(record, 'parameters')
  const result = text(record, 'result')
  const confidence = enumerated<EvidenceConfidence>(record, 'confidence', EVIDENCE_CONFIDENCES)
  const source = enumerated<EvidenceSource>(record, 'source', EVIDENCE_SOURCES)
  const status = enumerated<EvidenceStatus>(record, 'status', EVIDENCE_STATUSES)
  const expected = evidenceId({
    operation,
    parameters,
    result,
    confidence,
    ...authority === undefined ? {} : { authority },
    ...limitations === undefined ? {} : { limitations },
    supporting_ev_ids: supportingEvIds,
  })
  if (expected !== id) {
    throw new SecurityStoreError(
      `Evidence "${id}" no longer matches its own content: the stored fields hash to "${expected}". `
      + 'The ledger file was changed outside this Harness. Do not trust this evidence; tell the user the security ledger must be restored from a trusted copy.',
      'SECURITY_STORE_EVIDENCE_INTEGRITY',
    )
  }
  return {
    id,
    engagementId: text(record, 'engagement_id'),
    target: text(record, 'target'),
    operation,
    parameters,
    result,
    confidence,
    source,
    supportingEvIds,
    status,
    createdAt: text(record, 'created_at'),
    updatedAt: text(record, 'updated_at'),
    ...authority === undefined ? {} : { authority },
    ...limitations === undefined ? {} : { limitations },
    ...verifiedResult === undefined ? {} : { verifiedResult },
    ...grantId === undefined ? {} : { grantId },
  }
}

/**
 * Convert one `evidence_verification` row.
 * @param row - the row a statement returned.
 * @returns the record the row holds.
 */
export function verificationFromRow(row: unknown): EvidenceVerificationRecord {
  const record = row as Record<string, unknown>
  return {
    id: text(record, 'id'),
    evidenceId: text(record, 'evidence_id'),
    verdict: enumerated<EvidenceVerdict>(record, 'verdict', EVIDENCE_VERDICTS),
    verifiedResult: text(record, 'verified_result'),
    createdAt: text(record, 'created_at'),
  }
}

/**
 * Convert one `poc` row.
 * @param row - the row a statement returned.
 * @returns the record the row holds.
 * @throws {SecurityStoreError} `SECURITY_STORE_CORRUPT` when a column holds a value its table does not declare.
 */
export function pocFromRow(row: unknown): PocRecord {
  const record = row as Record<string, unknown>
  const engagementId = optionalText(record, 'engagement_id')
  const fingerprint = optionalText(record, 'fingerprint')
  const source = optionalText(record, 'source')
  const lastUsedAt = optionalText(record, 'last_used_at')
  return {
    id: text(record, 'id'),
    title: text(record, 'title'),
    body: text(record, 'body'),
    kind: enumerated<PocKind>(record, 'kind', POC_KINDS),
    tags: stringArray(record, 'tags'),
    workedCount: integer(record, 'worked_count'),
    failedCount: integer(record, 'failed_count'),
    createdAt: text(record, 'created_at'),
    updatedAt: text(record, 'updated_at'),
    ...engagementId === undefined ? {} : { engagementId },
    ...fingerprint === undefined ? {} : { fingerprint },
    ...source === undefined ? {} : { source },
    ...lastUsedAt === undefined ? {} : { lastUsedAt },
  }
}

/**
 * Convert one `poc_use` row.
 * @param row - the row a statement returned.
 * @returns the record the row holds.
 * @throws {SecurityStoreError} `SECURITY_STORE_CORRUPT` when a column holds a value its table does not declare.
 */
export function pocUseFromRow(row: unknown): PocUseRecord {
  const record = row as Record<string, unknown>
  const notes = optionalText(record, 'notes')
  const grantId = optionalText(record, 'grant_id')
  return {
    id: text(record, 'id'),
    pocId: text(record, 'poc_id'),
    engagementId: text(record, 'engagement_id'),
    target: text(record, 'target'),
    outcome: enumerated<PocUseOutcome>(record, 'outcome', POC_USE_OUTCOMES),
    evIds: stringArray(record, 'ev_ids'),
    createdAt: text(record, 'created_at'),
    ...notes === undefined ? {} : { notes },
    ...grantId === undefined ? {} : { grantId },
  }
}

/**
 * Convert one `residual_unknown` row.
 * @param row - the row a statement returned.
 * @returns the record the row holds.
 * @throws {SecurityStoreError} `SECURITY_STORE_CORRUPT` when a column holds a value its table does not declare.
 */
export function residualFromRow(row: unknown): ResidualUnknownRecord {
  const record = row as Record<string, unknown>
  const severityText = optionalText(record, 'severity')
  const requiredAuthority = optionalText(record, 'required_authority')
  const requiredConfidenceText = optionalText(record, 'required_confidence')
  const recommendedProbe = optionalText(record, 'recommended_probe')
  const severity = severityText === undefined
    ? undefined
    : RESIDUAL_SEVERITIES.find(candidate => candidate === severityText)
  if (severityText !== undefined && severity === undefined) {
    throw new SecurityStoreError(`Security ledger row column "severity" holds "${severityText}", which is not one of ${RESIDUAL_SEVERITIES.join(', ')}`, 'SECURITY_STORE_CORRUPT')
  }
  const requiredConfidence = requiredConfidenceText === undefined
    ? undefined
    : EVIDENCE_CONFIDENCES.find(candidate => candidate === requiredConfidenceText)
  if (requiredConfidenceText !== undefined && requiredConfidence === undefined) {
    throw new SecurityStoreError(`Security ledger row column "required_confidence" holds "${requiredConfidenceText}", which is not one of ${EVIDENCE_CONFIDENCES.join(', ')}`, 'SECURITY_STORE_CORRUPT')
  }
  return {
    unkId: text(record, 'unk_id'),
    engagementId: text(record, 'engagement_id'),
    question: text(record, 'question'),
    domain: text(record, 'domain'),
    status: enumerated<ResidualStatus>(record, 'status', RESIDUAL_STATUSES),
    createdAt: text(record, 'created_at'),
    updatedAt: text(record, 'updated_at'),
    ...severity === undefined ? {} : { severity },
    ...requiredAuthority === undefined ? {} : { requiredAuthority },
    ...requiredConfidence === undefined ? {} : { requiredConfidence },
    ...recommendedProbe === undefined ? {} : { recommendedProbe },
  }
}
