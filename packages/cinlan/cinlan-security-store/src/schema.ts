/**
 * Identity and migration of the security ledger database: the monotonic schema
 * version, the SQLite `application_id`, the tables a current database holds,
 * and the open-time step that creates, upgrades, or refuses a database.
 * @module @cinlan/clh-cinlan-security-store/src/schema
 */

import type { DatabaseSync } from 'node:sqlite'
import { SecurityStoreError } from './errors.ts'

/** Ledger schema version, monotonic; each increase has a step in {@link MIGRATIONS}. */
export const SCHEMA_VERSION = 4

/** SQLite `application_id` of a ledger database. */
export const APPLICATION_ID = 0x43534543

/** Tables every current database holds; a database missing one is refused. */
export const TABLES = [
  'engagement', 'asset', 'finding', 'evidence', 'evidence_verification', 'residual_unknown', 'score_point', 'score_hit', 'human_score',
  'poc', 'poc_fts', 'poc_use',
] as const

/** One ordered upgrade step between two schema versions. */
export interface MigrationStep {
  /** Version the database carries before the step. */
  readonly from: number
  /** Version the database carries after the step. */
  readonly to: number
  /**
   * Apply the step inside the caller's write transaction.
   * @param db - open database inside an immediate transaction.
   */
  apply(db: DatabaseSync): void
}

/** What {@link prepareSchema} needs beside the database. */
export interface SchemaOptions {
  /** Database path, named in every refusal. */
  readonly path: string
  /** Called before each upgrade step runs. */
  readonly onStep?: (step: MigrationStep) => void
}

/**
 * Every step from the first schema version to the current one, in order. A
 * test substitutes its own steps to prove the upgrade path.
 */
export const MIGRATIONS: readonly MigrationStep[] = [
  {
    from: 1,
    to: 2,
    apply(db) {
      db.exec(EVIDENCE_SQL)
    },
  },
  {
    from: 2,
    to: 3,
    apply(db) {
      db.exec(SCORE_SQL)
    },
  },
  {
    from: 3,
    to: 4,
    apply(db) {
      applyPocSchema(db)
    },
  },
]

/**
 * The evidence ledger of schema version 2: the content-addressed evidence
 * rows, one audit row per verification, and the residual unknowns. The
 * evidence table references its engagement and nothing else; `supporting_ev_ids`
 * holds plain ids, as the reference ledger does
 * (`docs/skills/research/dsh-purge/lib/redteam/evidence-ledger.mjs:60-74`).
 */
const EVIDENCE_SQL = `
CREATE TABLE evidence (
  id TEXT PRIMARY KEY,
  engagement_id TEXT NOT NULL REFERENCES engagement(id),
  target TEXT NOT NULL,
  operation TEXT NOT NULL,
  parameters TEXT NOT NULL,
  result TEXT NOT NULL,
  confidence TEXT NOT NULL,
  source TEXT NOT NULL,
  authority TEXT,
  limitations TEXT,
  supporting_ev_ids TEXT,
  verified_result TEXT,
  status TEXT NOT NULL,
  grant_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE evidence_verification (
  id TEXT PRIMARY KEY,
  evidence_id TEXT NOT NULL REFERENCES evidence(id),
  verdict TEXT NOT NULL,
  verified_result TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE residual_unknown (
  unk_id TEXT PRIMARY KEY,
  engagement_id TEXT NOT NULL REFERENCES engagement(id),
  question TEXT NOT NULL,
  domain TEXT NOT NULL,
  status TEXT NOT NULL,
  severity TEXT,
  required_authority TEXT,
  required_confidence TEXT,
  recommended_probe TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX evidence_by_engagement_created ON evidence (engagement_id, created_at);
CREATE INDEX evidence_by_engagement_target ON evidence (engagement_id, target);
CREATE INDEX evidence_by_engagement_status ON evidence (engagement_id, status);
CREATE INDEX evidence_verification_by_evidence ON evidence_verification (evidence_id);
CREATE INDEX residual_by_engagement_created ON residual_unknown (engagement_id, created_at);
CREATE INDEX residual_by_engagement_status ON residual_unknown (engagement_id, status);
`

/**
 * The machine-score tables of schema version 3: the score-point definitions a
 * deployment may edit, one row per score hit, and the operator's human score,
 * which is stored apart from the machine score and never added to it
 * (`docs/运维/攻击环境/评分双轨方案.md:43`). A hit's evidence ids are plain ids,
 * as the finding's evidence references are.
 */
const SCORE_SQL = `
CREATE TABLE score_point (
  rule_code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  group_name TEXT,
  tiers TEXT NOT NULL,
  cap INTEGER NOT NULL,
  dedup_scope TEXT NOT NULL,
  confirm TEXT,
  enabled INTEGER NOT NULL,
  builtin INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE score_hit (
  id TEXT PRIMARY KEY,
  engagement_id TEXT NOT NULL REFERENCES engagement(id),
  rule_code TEXT NOT NULL,
  points INTEGER NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  target TEXT NOT NULL,
  asset_id TEXT,
  service_key TEXT,
  system_name TEXT,
  data_scale TEXT,
  ipv6 INTEGER NOT NULL DEFAULT 0,
  self_created INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  ev_ids TEXT NOT NULL,
  proof TEXT,
  replay TEXT,
  script TEXT,
  notes TEXT,
  grant_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE human_score (
  engagement_id TEXT PRIMARY KEY REFERENCES engagement(id),
  r INTEGER NOT NULL,
  s INTEGER NOT NULL,
  e INTEGER NOT NULL,
  p INTEGER NOT NULL,
  o INTEGER NOT NULL,
  opsec TEXT,
  total INTEGER NOT NULL,
  notes TEXT,
  recorded_at TEXT NOT NULL
);
CREATE INDEX score_hit_by_engagement_rule ON score_hit (engagement_id, rule_code);
CREATE INDEX score_hit_by_engagement_status ON score_hit (engagement_id, status);
CREATE INDEX score_hit_by_engagement_created ON score_hit (engagement_id, created_at);
`

/**
 * The POC knowledge-base tables of schema version 4: the reusable proof-of-concept
 * records, the FTS5 index over their title, body, and tags, and the append-only
 * row every backfill writes. `fingerprint` is the binding key a record is
 * matched by; `engagement_id` is nullable, because a record may be reusable
 * across engagements. The FTS5 table is maintained on every write and joined to
 * `poc` by rowid.
 */
const POC_SQL = `
CREATE TABLE poc (
  id TEXT PRIMARY KEY,
  engagement_id TEXT REFERENCES engagement(id),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  kind TEXT NOT NULL,
  fingerprint TEXT,
  tags TEXT,
  source TEXT,
  worked_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  last_used_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE poc_use (
  id TEXT PRIMARY KEY,
  poc_id TEXT NOT NULL REFERENCES poc(id),
  engagement_id TEXT NOT NULL REFERENCES engagement(id),
  target TEXT NOT NULL,
  outcome TEXT NOT NULL,
  ev_ids TEXT NOT NULL,
  notes TEXT,
  grant_id TEXT,
  created_at TEXT NOT NULL
);
CREATE VIRTUAL TABLE poc_fts USING fts5(title, body, tags);
CREATE INDEX poc_by_fingerprint ON poc (fingerprint);
CREATE INDEX poc_by_engagement_created ON poc (engagement_id, created_at);
CREATE INDEX poc_by_kind ON poc (kind);
`

/**
 * Create the POC tables of schema version 4 inside the caller's write
 * transaction, after proving this `node:sqlite` build carries FTS5. A build
 * without it fails with a stable code instead of an opaque driver error, and
 * the caller rolls the transaction back, so the database is unchanged.
 * @param db - open database inside an immediate transaction.
 * @throws {SecurityStoreError} `SECURITY_STORE_POC_FTS_UNAVAILABLE` when the SQLite build cannot create an FTS5 table.
 */
function applyPocSchema(db: DatabaseSync): void {
  try {
    db.exec('CREATE VIRTUAL TABLE clh_fts5_probe USING fts5(probe)')
    db.exec('DROP TABLE clh_fts5_probe')
  } catch (error: unknown) {
    throw new SecurityStoreError(
      'The SQLite build behind this Node.js runtime cannot create an FTS5 table, so the POC knowledge base cannot be stored. '
      + 'Run this Harness on a Node.js build whose bundled SQLite carries FTS5; the ledger database is left unchanged.',
      'SECURITY_STORE_POC_FTS_UNAVAILABLE',
      { cause: error },
    )
  }
  db.exec(POC_SQL)
}

/** The tables and indexes of the current schema. */
const SCHEMA_SQL = `
CREATE TABLE engagement (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  status TEXT NOT NULL,
  scope TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE asset (
  id TEXT PRIMARY KEY,
  engagement_id TEXT NOT NULL REFERENCES engagement(id),
  target TEXT NOT NULL,
  kind TEXT NOT NULL,
  ports TEXT,
  fingerprint TEXT,
  priority TEXT,
  status TEXT,
  notes TEXT,
  grant_id TEXT,
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  UNIQUE (engagement_id, target, kind)
);
CREATE TABLE finding (
  id TEXT PRIMARY KEY,
  engagement_id TEXT NOT NULL REFERENCES engagement(id),
  target TEXT NOT NULL,
  title TEXT NOT NULL,
  severity TEXT NOT NULL,
  action TEXT NOT NULL,
  status TEXT,
  evidence_refs TEXT,
  notes TEXT,
  grant_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX asset_by_engagement_target ON asset (engagement_id, target);
CREATE INDEX finding_by_engagement_target ON finding (engagement_id, target);
CREATE INDEX finding_by_engagement_severity ON finding (engagement_id, severity);
CREATE INDEX finding_by_engagement_created ON finding (engagement_id, created_at);
`
  + EVIDENCE_SQL
  + SCORE_SQL

/**
 * Bring an opened database to the current schema inside the caller's write
 * transaction: an empty file becomes a current database, an older version is
 * upgraded one ordered step at a time, and anything else is refused. Any
 * refusal or step failure throws, and the database is unchanged once the
 * caller rolls back.
 * @param db - open database inside an immediate transaction.
 * @param options - database path and the step notice.
 * @param migrations - upgrade steps; the package's own unless a test substitutes others.
 * @throws {SecurityStoreError} `SECURITY_STORE_SCHEMA` for an unrelated or foreign database, a version newer
 * than this build, a version no step reads, or a database without the current tables, and
 * `SECURITY_STORE_POC_FTS_UNAVAILABLE` when the SQLite build cannot create the FTS5 index of the POC tables.
 */
export function prepareSchema(
  db: DatabaseSync,
  options: SchemaOptions,
  migrations: readonly MigrationStep[] = MIGRATIONS,
): void {
  const tables = (): Set<string> => new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()
    .map(row => readTableName(row)))
  const refuse = (reason: string): never => {
    throw new SecurityStoreError(`Security ledger database "${options.path}" ${reason}; it is left unchanged`, 'SECURITY_STORE_SCHEMA')
  }
  const version = readPragma(db, 'user_version')
  const application = readPragma(db, 'application_id')
  if (version === 0 && application === 0) {
    if (tables().size !== 0) refuse('is not a security ledger database')
    db.exec(SCHEMA_SQL)
    applyPocSchema(db)
    // Fixed integers of this package, never caller input.
    db.exec(`PRAGMA application_id = ${String(APPLICATION_ID)}; PRAGMA user_version = ${String(SCHEMA_VERSION)}`)
    return
  }
  if (application !== APPLICATION_ID) refuse('belongs to another application')
  if (version > SCHEMA_VERSION) {
    refuse(`has schema version ${String(version)}, newer than version ${String(SCHEMA_VERSION)} of this build; open it with the release that wrote it`)
  }
  let current = version
  while (current < SCHEMA_VERSION) {
    const step = migrations.find(candidate => candidate.from === current)
    if (step === undefined) return refuse(`has schema version ${String(current)}, which this build cannot upgrade`)
    options.onStep?.(step)
    step.apply(db)
    current = step.to
    db.exec(`PRAGMA user_version = ${String(current)}`)
  }
  const present = tables()
  if (!TABLES.every(name => present.has(name))) refuse(`has schema version ${String(current)} without its tables`)
}

/**
 * Read one integer pragma of an open database.
 * @param db - open database.
 * @param name - pragma name; a fixed identifier of this module, never caller input.
 * @returns the pragma's integer value.
 */
function readPragma(db: DatabaseSync, name: 'user_version' | 'application_id'): number {
  const row = db.prepare(`PRAGMA ${name}`).get()
  const value = row === undefined ? undefined : (row as Record<string, unknown>)[name]
  if (typeof value !== 'number') {
    throw new SecurityStoreError(`Security ledger database pragma "${name}" is not a number`, 'SECURITY_STORE_CORRUPT')
  }
  return value
}

/**
 * Read one table name from a `sqlite_master` row.
 * @param row - the row the query returned.
 * @returns the table name.
 */
function readTableName(row: unknown): string {
  const name = (row as Record<string, unknown>)['name']
  if (typeof name !== 'string') {
    throw new SecurityStoreError('Security ledger database table listing holds a row without a name', 'SECURITY_STORE_CORRUPT')
  }
  return name
}
