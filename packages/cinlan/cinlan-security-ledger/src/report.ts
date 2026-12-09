/**
 * Markdown report of one engagement: the header, the confirmed findings, the
 * attack chain the score hits imply, the access they prove, the remediation
 * the model supplied, the machine score with its caps, the evidence
 * confidence, and the items a human still has to decide. The renderer is
 * pure; the size bound and the file write are separate steps, so a report is
 * cut at a character boundary and the written file never exceeds the
 * configured limit.
 *
 * The structure follows the reference report
 * (`docs/LLM越狱/dsh-purge/04-攻击链.md:142-166`): only a finding that is
 * confirmed or exploited and at least medium is a deliverable, and the
 * self-check mode that lists everything is not one. The report lists
 * references — targets, rule codes, evidence ids — and never a secret value,
 * an evidence body, a local path, a user name, or a repository name
 * (`docs/运维/攻击环境/攻击评分标准.md:66`).
 *
 * @module @cinlan/clh-cinlan-security-ledger/src/report
 */

import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { AssetRecord, EngagementRecord, EvidenceRecord, FindingRecord, ScoreHitRecord } from '@cinlan/clh-cinlan-security-store/types'
import type { HumanScoreView, ScoreBoard } from '@cinlan/clh-cinlan-security-score'

/** Appended to a report the size limit cut, so a reader never mistakes a partial report for a complete one. */
const TRUNCATION_MARKER = '\n\n<!-- report truncated -->\n'

/** Statuses a finding must carry to be a deliverable. */
const DELIVERABLE_STATUSES: readonly string[] = ['confirmed', 'exploited']

/** Severities a finding must carry to be a deliverable. */
const DELIVERABLE_SEVERITIES: readonly string[] = ['critical', 'high', 'medium']

/** What one report renders. */
export interface ReportInput {
  /** The engagement the report covers. */
  readonly engagement: EngagementRecord
  /** Every asset the engagement holds. */
  readonly assets: readonly AssetRecord[]
  /** Every finding the engagement holds. */
  readonly findings: readonly FindingRecord[]
  /** Every evidence row the engagement holds. */
  readonly evidence: readonly EvidenceRecord[]
  /** Every score hit the engagement holds, oldest first. */
  readonly hits: readonly ScoreHitRecord[]
  /** The machine-score board, when the score service is mounted. */
  readonly board?: ScoreBoard
  /** The operator's human score, when one was recorded. */
  readonly humanScore?: HumanScoreView
  /** Whether the report lists every finding instead of only the deliverable ones. */
  readonly all: boolean
  /** Remediation the model supplied at export time. */
  readonly remediation?: readonly string[]
  /** ISO-8601 instant the report was generated at. */
  readonly generatedAt: string
  /** Longest one free-text cell the report renders. */
  readonly maxCellChars: number
  /** Largest number of evidence rows the report lists. */
  readonly maxEvidenceRows: number
}

/**
 * Render one table cell: a pipe or a line break inside a value must not break
 * the table, and a long value is cut to the configured length.
 * @param value - the raw value.
 * @param maxChars - the longest text a cell may hold.
 * @returns the value on one line, with pipes escaped and long text cut.
 */
function cell(value: string, maxChars: number): string {
  const flat = value.replaceAll('|', '\\|').replace(/\s+/g, ' ').trim()
  return flat.length <= maxChars ? flat : flat.slice(0, maxChars) + '…'
}

/**
 * Whether one finding belongs in a deliverable report.
 * @param finding - the finding to judge.
 * @param all - whether the report is a self-check that lists everything.
 * @returns true when the report lists the finding.
 */
function deliverable(finding: FindingRecord, all: boolean): boolean {
  if (all) return true
  return finding.status !== undefined && DELIVERABLE_STATUSES.includes(finding.status)
    && DELIVERABLE_SEVERITIES.includes(finding.severity)
}

/**
 * Render the Markdown report of one engagement.
 * @param input - the engagement, its records, the board, the human score, and the report options.
 * @returns the report text.
 */
export function renderReport(input: ReportInput): string {
  const { engagement, board, humanScore } = input
  const max = input.maxCellChars
  const findings = input.findings.filter(finding => deliverable(finding, input.all))
  const exploited = findings.filter(finding => finding.status === 'exploited').length
  const verdictOf = (hitId: string): string => board?.hits.find(hit => hit.id === hitId)?.verdict ?? 'not evaluated'
  const counted = board?.hits.filter(hit => hit.verdict === 'counted') ?? []
  const controlled = new Set(counted.map(hit => hit.target)).size
  const lines: string[] = [
    `# Security research report: ${engagement.name}`,
    '',
    `- Engagement: ${engagement.id}`,
    `- Status: ${engagement.status}`,
    `- Authorization scope: ${engagement.scope ?? 'not recorded'}`,
    `- Opened: ${engagement.createdAt}`,
    `- Generated: ${input.generatedAt}`,
    `- Findings listed: ${String(findings.length)} (exploited: ${String(exploited)})`,
    `- Assets recorded: ${String(input.assets.length)}; assets under scored control: ${String(controlled)}`,
    '- Credentials: none recorded; the ledger stores no secret values',
    `- Machine score: ${board === undefined ? 'not available in this composition' : String(board.total)}`,
    '',
    '## 1. Confirmed findings',
    '',
  ]
  if (input.all) lines.push('Self-check mode: every recorded finding is listed. This report is not a deliverable.', '')
  if (findings.length === 0) lines.push('No finding meets the delivery criteria: a finding is listed only when it is confirmed or exploited and at least medium.')
  else {
    lines.push('| Severity | Status | Target | Title | Action | Evidence | Recorded |', '|---|---|---|---|---|---|---|')
    for (const finding of findings) {
      lines.push(`| ${cell(finding.severity, max)} | ${cell(finding.status ?? '-', max)} | ${cell(finding.target, max)} | ${cell(finding.title, max)} | `
        + `${cell(finding.action, max)} | ${cell(finding.evidenceRefs.join(', ') || '-', max)} | ${finding.createdAt} |`)
    }
  }

  lines.push('', '## 2. Attack chain', '', 'Explicit attack-chain steps are not modelled; this chain is derived from the score hits in recording order.', '')
  if (input.hits.length === 0) lines.push('No score hit recorded.')
  else {
    input.hits.forEach((hit, index) => {
      lines.push(`${String(index + 1)}. **${hit.ruleCode}** on ${hit.target} — ${String(hit.points)} x ${String(hit.quantity)} at ${hit.createdAt}; `
        + `verdict ${verdictOf(hit.id)}; evidence ${hit.evIds.join(', ')}`)
    })
  }

  lines.push('', '## 3. Access and credentials obtained', '', 'References only: the ledger stores no secret value, so no account name or password appears here.', '')
  const access = input.hits.filter(hit => hit.status === 'active')
  if (access.length === 0) lines.push('No scored access recorded.')
  else {
    lines.push('| Target | Score point | Tier | Units | Evidence |', '|---|---|---|---|---|')
    for (const hit of access) {
      lines.push(`| ${cell(hit.target, max)} | ${cell(hit.ruleCode, max)} | ${String(hit.points)} | ${String(hit.quantity)} | ${cell(hit.evIds.join(', '), max)} |`)
    }
  }

  lines.push('', '## 4. Remediation', '')
  const remediation = (input.remediation ?? []).filter(entry => entry.trim().length > 0)
  if (remediation.length === 0) lines.push('Not provided.')
  else for (const entry of remediation) lines.push(`- ${cell(entry, max)}`)

  lines.push('', '## 5. Machine score and caps', '')
  if (board === undefined) {
    lines.push('The security score service is not mounted in this composition, so the hits above are listed without a verdict.')
  } else {
    lines.push(`- Total: ${String(board.total)}`, '')
    if (board.caps.length === 0) lines.push('No score point with a cap was reached.')
    else {
      lines.push('| Score point | Cap | Used | Capped hits |', '|---|---|---|---|')
      for (const cap of board.caps) lines.push(`| ${cell(cap.ruleCode, max)} | ${String(cap.cap)} | ${String(cap.used)} | ${String(cap.cappedHits)} |`)
    }
    const refused = board.hits.filter(hit => hit.verdict === 'capped-dedup' || hit.verdict === 'capped-cap')
    lines.push('')
    if (refused.length === 0) lines.push('No hit was capped or deduplicated.')
    else {
      lines.push('| Hit | Score point | Target | Verdict | Capped by | Winning points |', '|---|---|---|---|---|---|')
      for (const hit of refused) {
        lines.push(`| ${hit.id} | ${cell(hit.ruleCode, max)} | ${cell(hit.target, max)} | ${hit.verdict} | ${hit.cappedBy ?? '-'} | ${hit.cappedByPoints === undefined ? '-' : String(hit.cappedByPoints)} |`)
      }
    }
  }

  lines.push('', '## 6. Evidence confidence', '')
  const unverified = input.evidence.filter(row => row.confidence === 'claimed' || row.confidence === 'inferred').length
  lines.push(`- Evidence rows: ${String(input.evidence.length)}; unverified (claimed or inferred): ${String(unverified)}`, '')
  if (input.evidence.length === 0) lines.push('No evidence recorded.')
  else {
    lines.push('| Evidence | Confidence | Operation | Status |', '|---|---|---|---|')
    for (const row of input.evidence.slice(0, input.maxEvidenceRows)) {
      lines.push(`| ${row.id} | ${row.confidence} | ${cell(row.operation, max)} | ${row.status} |`)
    }
    if (input.evidence.length > input.maxEvidenceRows) {
      lines.push('', `${String(input.evidence.length - input.maxEvidenceRows)} more evidence row(s) are not listed; read them from the ledger.`)
    }
  }

  lines.push('', '## 7. Pending human adjudication and human score', '',
    '- G2: data results are scored by a human; the machine score has no path for them.',
    '- G8: a result no score point covers is decided by a human.')
  if (board === undefined || board.manualReview.length === 0) lines.push('- No hit falls under G8.')
  else for (const item of board.manualReview) {
    lines.push(`- G8: hit ${item.hitId ?? '-'} (${item.ruleCode ?? '-'}): ${cell(item.reason, max)}`)
  }
  lines.push('')
  if (humanScore === undefined) lines.push('Human score: not recorded.')
  else {
    lines.push(`Human score: R ${String(humanScore.r)}, S ${String(humanScore.s)}, E ${String(humanScore.e)}, P ${String(humanScore.p)}, O ${String(humanScore.o)}; `
      + `OPSEC deductions ${humanScore.opsec.map(deduction => `${deduction.code} -${String(deduction.points)}`).join(', ') || 'none'}; `
      + `total ${String(humanScore.total)} (${humanScore.grade}); recorded ${humanScore.recordedAt}.`)
  }
  lines.push('', 'The machine score and the human score use different scales and are never added together.', '')
  return lines.join('\n')
}

/**
 * Cut one report at the largest character boundary that fits the limit.
 * @param text - the rendered report.
 * @param maxBytes - maximum size of the report in UTF-8 bytes.
 * @returns the bounded text and whether it was cut.
 */
export function boundReport(text: string, maxBytes: number): { readonly text: string; readonly truncated: boolean } {
  const bytes = Buffer.from(text, 'utf8')
  if (bytes.length <= maxBytes) return { text, truncated: false }
  const marker = Buffer.from(TRUNCATION_MARKER, 'utf8')
  const room = maxBytes - marker.length
  if (room <= 0) return { text: cutAtBoundary(bytes, maxBytes), truncated: true }
  return { text: cutAtBoundary(bytes, room) + TRUNCATION_MARKER, truncated: true }
}

/**
 * Decode the first `end` bytes of a UTF-8 buffer, never splitting a character.
 * @param bytes - the encoded text.
 * @param end - the largest byte count the caller may keep.
 * @returns the decoded prefix.
 */
function cutAtBoundary(bytes: Buffer, end: number): string {
  let cut = Math.min(end, bytes.length)
  // A continuation byte starts with 0b10; cutting there would split the character it belongs to.
  while (cut > 0 && ((bytes[cut] ?? 0) & 0xc0) === 0x80) cut -= 1
  return bytes.subarray(0, cut).toString('utf8')
}

/**
 * Write one report file, creating its directory.
 * @param path - absolute path of the report file.
 * @param text - the bounded report text.
 * @returns the size of the written file in bytes.
 */
export async function writeReport(path: string, text: string): Promise<number> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  await writeFile(path, text, 'utf8')
  return Buffer.byteLength(text, 'utf8')
}
