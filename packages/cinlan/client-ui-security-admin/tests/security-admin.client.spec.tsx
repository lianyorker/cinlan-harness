// @vitest-environment jsdom
/**
 * Security research settings surfaces over injected doubles: the settings page
 * and its six cards, the Orchestration page and its composition view, the
 * Session panel section with its preset-fallback alert, the Environment row,
 * and the eight dictionaries.
 */
import type { ReactNode } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeTranslate } from '@cinlan/clh-client-test-runtime'
import type { SessionListState, UseProjection } from '@cinlan/clh-api-session-controller/client'
import type { SessionId } from '@cinlan/clh-session/types'
import type { RemoteEndpoint } from '@cinlan/clh-api-remote-access/client'
// Type-only: the endpoint tables the access seat's action union is built from.
import type {} from '@cinlan/clh-cinlan-security-admin/remote'
import type {} from '@cinlan/clh-cinlan-security-range/remote'
import type {} from '@cinlan/clh-agent-preset-registry/remote'
import type {
  BackendConfigView, BackendView, EgressConfigView, EgressVerification, Grant, GrantListingView, HumanScoreView, HumanScoreWrite,
  PreflightReport, ScorePointSave, ScoreRule, SessionPresetView, ToolkitConfigView, ToolkitView,
} from '@cinlan/clh-cinlan-security-admin/types'
import type { EngagementSummary, LedgerPage, PocRecord } from '@cinlan/clh-cinlan-security-range/types'
import type { AgentPresetDocument, AgentPresetRoster } from '@cinlan/clh-agent-preset-registry/types'
import type { LocalizedText } from '@cinlan/clh-package-manifest'
import { BackendsCard } from '../src/client/BackendsCard.tsx'
import { GrantsCard } from '../src/client/GrantsCard.tsx'
import { KnowledgeCard } from '../src/client/KnowledgeCard.tsx'
import { PreflightCard } from '../src/client/PreflightCard.tsx'
import { OrchestrationPanel } from '../src/client/OrchestrationPanel.tsx'
import { ScoreCard } from '../src/client/ScoreCard.tsx'
import { SecurityEnvironmentRow, type SecurityEnvironmentRowProps } from '../src/client/SecurityEnvironmentRow.tsx'
import { SecuritySection, type SecuritySectionProps } from '../src/client/SecuritySection.tsx'
import { SecurityOrchestrationSection } from '../src/client/SecurityOrchestrationSection.tsx'
import { SecuritySettingsSection } from '../src/client/SecuritySettingsSection.tsx'
import { ToolkitCard } from '../src/client/ToolkitCard.tsx'
import css from '../src/client/SecurityAdmin.module.css'
import type { GrantDialogRequest } from '../src/client/grantDialogRequest.ts'
import { readTargetLine, readTargetLines, thirtyDayWindow, validateDraft, windowOf, type DraftInput } from '../src/client/grantForm.ts'
import { de, en, es, fr, ja, pt, ru, zh, type CinlanSecurityAdminKey } from '../src/client/locales.ts'
import type {
  BackendsCardProps, GrantsCardProps, KnowledgeCardProps, OrchestrationPanelProps, PreflightCardProps, ScoreCardProps,
  SecurityOrchestrationSectionProps, SecuritySettingsSectionProps, ToolkitCardProps,
} from '../src/client/slots.ts'

// The components' props types carry the namespace-bound `t` seat only once the plugin entry merges the key;
// the spec imports the components directly, so it repeats that one-line merge instead of loading the entry.
declare module '@cinlan/clh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    'cinlanSecurityAdmin': CinlanSecurityAdminKey
  }
}

const t = makeTranslate(en)

/** The locale resolver the composition view reads declared copy through; this spec renders Chinese. */
const resolveZh = (text: LocalizedText): string => typeof text === 'string' ? text : text.zh ?? text.en

// The aggregate program merges every framework seat of the assembled client; a spec drives only the seats
// its behavior needs, so each surface is narrowed to the props it is rendered with.
const Grants = GrantsCard as (props: Pick<GrantsCardProps, 'listGrants' | 'listBackends' | 'saveGrant' | 'removeGrant' | 'useRemoteAccess' | 'useGrantDialogRequest' | 't'>) => ReactNode
const Backends = BackendsCard as (props: Pick<BackendsCardProps, 'listBackends' | 'describeEgress' | 'verifyEgress' | 'useRemoteAccess' | 't'>) => ReactNode
const Preflight = PreflightCard as (props: Pick<PreflightCardProps, 'preflight' | 'listBackends' | 'listGrants' | 'describeEgress' | 'describeToolkitConfig' | 'describeEgressConfig' | 'describeBackendConfig' | 'invalidateEgress' | 'verifyEgress' | 'requestGrantDialog' | 'useRemoteAccess' | 't'>) => ReactNode
const Toolkit = ToolkitCard as (props: Pick<ToolkitCardProps, 'describeToolkit' | 't'>) => ReactNode
const Score = ScoreCard as (props: Pick<ScoreCardProps, 'listScorePoints' | 'saveScorePoint' | 'getHumanScore' | 'recordHumanScore' | 'listEngagements' | 'useRemoteAccess' | 't'>) => ReactNode
const Knowledge = KnowledgeCard as (props: Pick<KnowledgeCardProps, 'listPocs' | 't'>) => ReactNode
const Orchestration = OrchestrationPanel as (props: Pick<OrchestrationPanelProps, 'listPresets' | 'readPreset' | 'resolveText' | 't'>) => ReactNode
const Section = SecuritySection as (props: Pick<SecuritySectionProps, 'sessionId' | 'useProjection' | 'useSessions' | 'describeSessionPreset' | 'startSecuritySession' | 't'>) => ReactNode
const Row = SecurityEnvironmentRow as (props: Pick<SecurityEnvironmentRowProps, 'listBackends' | 'describeEgress' | 'listGrants' | 'describeToolkit' | 'useRemoteAccess' | 't'>) => ReactNode
const Page = SecuritySettingsSection as (props: Pick<SecuritySettingsSectionProps, 'renderSlot' | 't'>) => ReactNode
const OrchestrationPage = SecurityOrchestrationSection as (props: Pick<SecurityOrchestrationSectionProps, 'renderSlot' | 't'>) => ReactNode

/** The bound request hook the authorization-scope card reads, answering one sequence. */
const dialogRequest = (sequence: number) => <S,>(selector: (request: GrantDialogRequest) => S): S => selector({ sequence })

/** The access seat every card receives; it answers from `allowed`. */
function rootSeats(allowed: readonly RemoteEndpoint[] = []) {
  return { useRemoteAccess: (action: RemoteEndpoint) => allowed.includes(action) }
}

/** A projection seat answering the given whole values by key. */
function projections(values: Readonly<Record<string, unknown>>): UseProjection {
  const read = (key: string, selector?: (value: never) => unknown): unknown =>
    selector === undefined ? values[key] : selector(values[key] as never)
  return read
}

const grant = (id: string, overrides: Partial<Grant> = {}): Grant => ({
  id,
  name: `Grant ${id}`,
  scope: 'lab',
  targets: ['10.0.0.5', '*.example.com'],
  actions: ['recon', 'scan'],
  window: { from: '2026-01-01T00:00:00.000Z', to: '2026-12-31T00:00:00.000Z' },
  ...overrides,
})

/** The grant store as one read answers it; a listing states `strict` unless a case says otherwise, so the strict copy stays covered. */
const listing = (grants: readonly Grant[], skipped: GrantListingView['skipped'] = []): GrantListingView => ({ grants, skipped, authorization: 'strict' })

/** The same listing under open authorization. */
const openListing = (grants: readonly Grant[] = []): GrantListingView => ({ ...listing(grants), authorization: 'open' })

/** One record that declares no window, so it stays valid until it is removed. */
const longLivedGrant = (id: string, overrides: Partial<Grant> = {}): Grant => {
  const { window: _window, ...rest } = grant(id, overrides)
  return rest
}

const backend = (id: string, overrides: Partial<BackendView> = {}): BackendView => ({
  id, kind: 'ssh-exec', label: `Host ${id}`, hops: [], chain: 'direct', trust: 'high', concurrency: null, ...overrides,
})

/** The declared tools and probe limits one read answers. */
const toolkitConfig = (): ToolkitConfigView => ({
  tools: [{ name: 'nmap', requiredFor: ['recon'], versionDeclared: true, proxyDeclared: false }],
  probeTtlMs: 60_000,
  probeTimeoutMs: 5_000,
})

/** The declared egress probe endpoints one read answers. */
const egressConfig = (): EgressConfigView => ({
  egressProbeUrls: ['https://probe.example.com/address'],
  probeProgram: 'curl',
  dnsProbe: null,
  verifyTtlMs: 120_000,
})

/** The limits the backend registry applies to every run. */
const backendConfig = (): BackendConfigView => ({
  maxConcurrentPerBackend: 2, maxTimeoutMs: 300_000, maxOutputBytes: 262_144, tunnelTimeoutMs: 15_000,
})

const egress = (backendId: string, status: EgressVerification['status']): EgressVerification => ({
  backendId, mode: 'backend-direct', status, hostHashes: [], backendHashes: [], checkedAt: 1_767_225_600_000, expiresAt: null,
  detail: `${status} detail`,
})

const preflight = (backendId: string): PreflightReport => ({
  backendId, status: 'blocked', checkedAt: 1_767_225_600_000,
  checks: [
    { check: 'connectivity', status: 'ok', detail: 'reachable' },
    { check: 'host-key', status: 'ok', detail: 'accepted' },
    { check: 'jump-chain', status: 'ok', detail: 'reached directly' },
    { check: 'hop-trust', status: 'ok', detail: 'every hop accepted' },
    { check: 'egress', status: 'ok', detail: 'verified' },
    { check: 'proxy-pool', status: 'ok', detail: 'no pool is declared' },
    { check: 'toolchain', status: 'blocked', detail: 'not installed: nmap' },
    { check: 'resources', status: 'ok', detail: 'admitted a probe' },
    { check: 'helper', status: 'ok', detail: 'no helper is needed' },
  ],
})

const toolchain = (backendId: string): ToolkitView => ({
  backendId,
  toolchain: {
    backendId, checkedAt: 1, expiresAt: 2,
    tools: [{ name: 'nmap', state: 'present', version: '7.94' }, { name: 'nuclei', state: 'missing' }],
  },
})

const scorePoint = (ruleCode: string): ScoreRule => ({
  ruleCode, name: `Point ${ruleCode}`, groupName: 'web', tiers: [10, 20], cap: 100, dedupScope: 'service', enabled: true, builtin: true,
})

const humanScore = (engagementId: string): HumanScoreView => ({
  engagementId, r: 10, s: 20, e: 30, p: 40, o: 50, opsec: [{ code: 'OPSEC-1', points: 5 }], total: 145,
  recordedAt: '2026-02-01T00:00:00.000Z', grade: 'pass',
})

const poc = (title: string): PocRecord => ({
  id: `poc-${title}`, title, body: 'curl', kind: 'poc', fingerprint: 'nginx', tags: [], workedCount: 2, failedCount: 1,
  lastUsedAt: '2026-02-04T00:00:00.000Z', createdAt: '2026-02-01T00:00:00.000Z', updatedAt: '2026-02-04T00:00:00.000Z',
})

const engagement = (id: string): EngagementSummary => ({ id, name: `Engagement ${id}`, status: 'active', createdAt: '2026-02-01T00:00:00.000Z' })

afterEach(cleanup)

describe('security settings page', () => {
  it('titles the page and renders the unavailable state in the place of a card the session may not read', () => {
    const renderSlot = ((key: string, _owner: object, opts?: { fallback?: ReactNode }): ReactNode =>
      key === 'settings.securityResearch.grants' ? <p>grants</p> : opts?.fallback) as SecuritySettingsSectionProps['renderSlot']
    render(<Page renderSlot={renderSlot} t={t} />)
    expect(screen.getByRole('heading', { level: 2, name: en['settings.title'] })).toBeTruthy()
    expect(screen.getByText('grants')).toBeTruthy()
    expect(screen.getAllByText(en['card.denied'])).toHaveLength(5)
  })

  it('carries every key in every dictionary', () => {
    const keys = Object.keys(zh).sort()
    for (const dictionary of [en, ja, es, fr, de, ru, pt]) {
      expect(Object.keys(dictionary).sort()).toEqual(keys)
      for (const key of keys) expect(dictionary[key as CinlanSecurityAdminKey]).toBeTruthy()
    }
  })

  it('never renders raw HTML', () => {
    const renderSlot = ((_key: string, _owner: object, opts?: { fallback?: ReactNode }): ReactNode =>
      opts?.fallback) as SecuritySettingsSectionProps['renderSlot']
    const { container } = render(<Page renderSlot={renderSlot} t={t} />)
    expect(container.querySelector('[dangerouslysetinnerhtml]')).toBeNull()
    expect(container.innerHTML).not.toContain('dangerouslySetInnerHTML')
  })
})

describe('authorization scope card', () => {
  it('lists the grants and every file the store skipped', async () => {
    render(<Grants
      useGrantDialogRequest={dialogRequest(0)}
      {...rootSeats(['securityAdmin/saveGrant', 'securityAdmin/removeGrant'])}
      listGrants={async () => listing([grant('lab-1')], [{ file: 'broken.json', reason: 'targets must not be empty' }])}
      listBackends={async () => [backend('lab-local')]}
      saveGrant={async () => {}}
      removeGrant={async () => {}}
      t={t}
    />)

    expect((await screen.findByText('Grant lab-1 (lab-1)')).textContent).toContain('lab-1')
    expect(screen.getByText(en['grants.skipped'].replace('{count}', '1'))).toBeTruthy()
    expect(screen.getByText(/broken\.json: targets must not be empty/)).toBeTruthy()
    expect(screen.getByText(en['grants.row.window'].replace('{from}', '2026-01-01T00:00:00.000Z').replace('{to}', '2026-12-31T00:00:00.000Z'))).toBeTruthy()
  })

  it('saves a new grant through the injected write and reads the list again', async () => {
    const listGrants = vi.fn(async () => listing([]))
    const saveGrant = vi.fn(async (_grant: Grant) => {})
    render(<Grants
      useGrantDialogRequest={dialogRequest(0)}
      {...rootSeats(['securityAdmin/saveGrant'])}
      listGrants={listGrants}
      listBackends={async () => [backend('lab-local')]}
      saveGrant={saveGrant}
      removeGrant={async () => {}}
      t={t}
    />)
    await screen.findByText(en['grants.empty'])

    fireEvent.click(screen.getByRole('button', { name: en['grants.new'] }))
    fireEvent.change(screen.getByLabelText(en['grants.form.id']), { target: { value: 'lab-2' } })
    fireEvent.change(screen.getByLabelText(en['grants.form.name']), { target: { value: 'Lab two' } })
    fireEvent.change(screen.getByLabelText(en['grants.form.targets']), { target: { value: '10.0.0.9\n' } })
    fireEvent.click(screen.getByRole('checkbox', { name: en['grants.action.scan'] }))
    fireEvent.change(screen.getByLabelText(en['grants.form.from']), { target: { value: '2026-01-01T00:00' } })
    fireEvent.change(screen.getByLabelText(en['grants.form.to']), { target: { value: '2026-12-31T00:00' } })
    fireEvent.click(screen.getByRole('button', { name: en['grants.form.save'] }))

    await waitFor(() => { expect(saveGrant).toHaveBeenCalledTimes(1) })
    expect(saveGrant.mock.calls[0]?.[0]).toMatchObject({ id: 'lab-2', name: 'Lab two', scope: 'lab', targets: ['10.0.0.9'], actions: ['scan'] })
    await waitFor(() => { expect(listGrants).toHaveBeenCalledTimes(2) })
  })

  it('keeps every field the form does not own when a loaded record is edited', async () => {
    const stored = grant('lab-1', {
      backends: ['lab-local'],
      proxyEntries: { recon: 'airport-1' },
      egressPolicy: { requireNonHostEgress: true },
      evidencePolicy: 'keep-all',
    })
    const saveGrant = vi.fn(async (_grant: Grant) => {})
    render(<Grants
      useGrantDialogRequest={dialogRequest(0)}
      {...rootSeats(['securityAdmin/saveGrant'])}
      listGrants={async () => listing([stored])}
      listBackends={async () => [backend('lab-local')]}
      saveGrant={saveGrant}
      removeGrant={async () => {}}
      t={t}
    />)
    await screen.findByText('Grant lab-1 (lab-1)')

    fireEvent.click(screen.getByRole('button', { name: en['grants.edit'] }))
    expect(screen.getByText(en['grants.form.advancedNote'])).toBeTruthy()
    fireEvent.change(screen.getByLabelText(en['grants.form.name']), { target: { value: 'Renamed' } })
    fireEvent.click(screen.getByRole('button', { name: en['grants.form.save'] }))

    await waitFor(() => { expect(saveGrant).toHaveBeenCalledTimes(1) })
    expect(saveGrant.mock.calls[0]?.[0]).toMatchObject({
      id: 'lab-1',
      name: 'Renamed',
      backends: ['lab-local'],
      proxyEntries: { recon: 'airport-1' },
      egressPolicy: { requireNonHostEgress: true },
      evidencePolicy: 'keep-all',
    })
  })

  it('offers the declared backends and saves the ones the operator selects', async () => {
    const saveGrant = vi.fn(async (_grant: Grant) => {})
    render(<Grants
      useGrantDialogRequest={dialogRequest(0)}
      {...rootSeats(['securityAdmin/saveGrant', 'securityAdmin/listBackends'])}
      listGrants={async () => listing([grant('lab-1')])}
      listBackends={async () => [backend('lab-local'), backend('ops-vm')]}
      saveGrant={saveGrant}
      removeGrant={async () => {}}
      t={t}
    />)
    await screen.findByText('Grant lab-1 (lab-1)')

    fireEvent.click(screen.getByRole('button', { name: en['grants.edit'] }))
    expect(screen.getByText(en['grants.form.backendsHint'])).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox', { name: 'ops-vm' }))
    fireEvent.click(screen.getByRole('button', { name: en['grants.form.save'] }))

    await waitFor(() => { expect(saveGrant).toHaveBeenCalledTimes(1) })
    expect(saveGrant.mock.calls[0]?.[0]).toMatchObject({ id: 'lab-1', backends: ['ops-vm'] })
  })

  it('names every field that is missing before it calls the service', async () => {
    const saveGrant = vi.fn(async () => {})
    render(<Grants
      useGrantDialogRequest={dialogRequest(0)}
      {...rootSeats(['securityAdmin/saveGrant'])}
      listGrants={async () => listing([])}
      listBackends={async () => [backend('lab-local')]}
      saveGrant={saveGrant}
      removeGrant={async () => {}}
      t={t}
    />)
    await screen.findByText(en['grants.empty'])

    fireEvent.click(screen.getByRole('button', { name: en['grants.new'] }))
    fireEvent.click(screen.getByRole('button', { name: en['grants.form.save'] }))

    expect(await screen.findByText(en['grants.form.id.required'])).toBeTruthy()
    expect(screen.getByText(en['grants.form.name.required'])).toBeTruthy()
    expect(screen.getByText(en['grants.form.targets.required'])).toBeTruthy()
    expect(screen.getByText(en['grants.form.actions.required'])).toBeTruthy()
    expect((await screen.findByRole('alert')).textContent).toBe(en['grants.form.invalid'])
    expect(saveGrant).not.toHaveBeenCalled()
  })

  it('shows the reason the owning service refused a record, unchanged', async () => {
    render(<Grants
      useGrantDialogRequest={dialogRequest(0)}
      {...rootSeats(['securityAdmin/saveGrant'])}
      listGrants={async () => listing([])}
      listBackends={async () => [backend('lab-local')]}
      saveGrant={async () => { throw new Error('securityAdmin.saveGrant failed: security-admin/invalid-request: the request is not usable: window.from must be earlier than window.to') }}
      removeGrant={async () => {}}
      t={t}
    />)
    await screen.findByText(en['grants.empty'])

    fireEvent.click(screen.getByRole('button', { name: en['grants.new'] }))
    fireEvent.change(screen.getByLabelText(en['grants.form.id']), { target: { value: 'lab-3' } })
    fireEvent.change(screen.getByLabelText(en['grants.form.name']), { target: { value: 'Lab three' } })
    fireEvent.change(screen.getByLabelText(en['grants.form.targets']), { target: { value: '10.0.0.9' } })
    fireEvent.click(screen.getByRole('checkbox', { name: en['grants.action.recon'] }))
    fireEvent.change(screen.getByLabelText(en['grants.form.from']), { target: { value: '2026-01-01T00:00' } })
    fireEvent.change(screen.getByLabelText(en['grants.form.to']), { target: { value: '2026-12-31T00:00' } })
    fireEvent.click(screen.getByRole('button', { name: en['grants.form.save'] }))

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('security-admin/invalid-request')
    expect(alert.textContent).toContain('window.from must be earlier than window.to')
  })

  it('removes a grant after the confirmation and reads the list again', async () => {
    const listGrants = vi.fn(async () => listing([grant('lab-1')]))
    const removeGrant = vi.fn(async (_id: string) => {})
    render(<Grants
      useGrantDialogRequest={dialogRequest(0)}
      {...rootSeats(['securityAdmin/removeGrant'])}
      listGrants={listGrants}
      listBackends={async () => [backend('lab-local')]}
      saveGrant={async () => {}}
      removeGrant={removeGrant}
      t={t}
    />)
    await screen.findByText('Grant lab-1 (lab-1)')

    fireEvent.click(screen.getByRole('button', { name: en['grants.delete'] }))
    expect(await screen.findByText(en['grants.delete.confirm'].replace('{id}', 'lab-1'))).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en['grants.delete.ok'] }))

    await waitFor(() => { expect(removeGrant).toHaveBeenCalledWith('lab-1') })
    await waitFor(() => { expect(listGrants).toHaveBeenCalledTimes(2) })
  })

  it('reports a failed read and hides the writes the session may not call', async () => {
    render(<Grants
      useGrantDialogRequest={dialogRequest(0)}
      {...rootSeats([])}
      listGrants={async () => { throw new Error('securityAdmin.listGrants failed: security-admin/failed: unreadable') }}
      listBackends={async () => [backend('lab-local')]}
      saveGrant={async () => {}}
      removeGrant={async () => {}}
      t={t}
    />)

    expect((await screen.findByRole('alert')).textContent).toContain('unreadable')
    expect(screen.getByText(en['grants.writeDenied'])).toBeTruthy()
    expect(screen.queryByRole('button', { name: en['grants.new'] })).toBeNull()
  })
  it('keeps the dialog footer outside its scrolling body and shows the save error above the actions', async () => {
    render(<Grants
      useGrantDialogRequest={dialogRequest(0)}
      {...rootSeats(['securityAdmin/saveGrant'])}
      listGrants={async () => listing([])}
      listBackends={async () => [backend('lab-local')]}
      saveGrant={async () => { throw new Error('the record is larger than 65536 bytes') }}
      removeGrant={async () => {}}
      t={t}
    />)
    await screen.findByText(en['grants.empty'])
    fireEvent.click(screen.getByRole('button', { name: en['grants.new'] }))

    const dialog = screen.getByRole('dialog')
    const body = dialog.firstElementChild
    const footer = dialog.lastElementChild
    const save = screen.getByRole('button', { name: en['grants.form.save'] })
    const cancel = screen.getByRole('button', { name: en['grants.cancel'] })
    expect(String(dialog.getAttribute('class'))).toContain(String(css.grantDialog))
    expect(String(body?.getAttribute('class'))).toContain(String(css.grantDialogContent))
    // The actions sit outside the scrolling body, so a long form never pushes them out of the dialog.
    expect(footer?.contains(save)).toBe(true)
    expect(footer?.contains(cancel)).toBe(true)
    expect(body?.contains(save)).toBe(false)

    fireEvent.change(screen.getByLabelText(en['grants.form.id']), { target: { value: 'lab-2' } })
    fireEvent.change(screen.getByLabelText(en['grants.form.name']), { target: { value: 'Lab two' } })
    fireEvent.change(screen.getByLabelText(en['grants.form.targets']), { target: { value: '10.0.0.9' } })
    fireEvent.click(screen.getByRole('checkbox', { name: en['grants.action.recon'] }))
    fireEvent.click(save)

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe(en['grants.saveFailed'].replace('{message}', 'the record is larger than 65536 bytes'))
    expect(footer?.contains(alert)).toBe(true)
    expect(body?.contains(alert)).toBe(false)
  })

  it('names each field that is not in order and takes the refusal away when a field changes', async () => {
    const saveGrant = vi.fn(async () => {})
    render(<Grants
      useGrantDialogRequest={dialogRequest(0)}
      {...rootSeats(['securityAdmin/saveGrant'])}
      listGrants={async () => listing([])}
      listBackends={async () => [backend('lab-local')]}
      saveGrant={saveGrant}
      removeGrant={async () => {}}
      t={t}
    />)
    await screen.findByText(en['grants.empty'])
    fireEvent.click(screen.getByRole('button', { name: en['grants.new'] }))
    fireEvent.change(screen.getByLabelText(en['grants.form.id']), { target: { value: 'Lab 2' } })
    fireEvent.change(screen.getByLabelText(en['grants.form.from']), { target: { value: '2026-01-01T00:00' } })
    fireEvent.click(screen.getByRole('button', { name: en['grants.form.save'] }))

    expect(await screen.findByText(en['grants.form.id.invalid'])).toBeTruthy()
    expect(screen.getByText(en['grants.form.name.required'])).toBeTruthy()
    expect(screen.getByText(en['grants.form.targets.required'])).toBeTruthy()
    expect(screen.getByText(en['grants.form.actions.required'])).toBeTruthy()
    expect(screen.getByText(en['grants.form.window.half'])).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toBe(en['grants.form.invalid'])
    expect(saveGrant).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText(en['grants.form.id']), { target: { value: 'lab-2' } })

    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByText(en['grants.form.id.invalid'])).toBeNull()
    expect(screen.getByText(en['grants.form.name.required'])).toBeTruthy()
  })

  it('normalizes a pasted URL to its host, says so, and passes a line it cannot read through', async () => {
    const saveGrant = vi.fn(async (_grant: Grant) => {})
    render(<Grants
      useGrantDialogRequest={dialogRequest(0)}
      {...rootSeats(['securityAdmin/saveGrant'])}
      listGrants={async () => listing([])}
      listBackends={async () => [backend('lab-local')]}
      saveGrant={saveGrant}
      removeGrant={async () => {}}
      t={t}
    />)
    await screen.findByText(en['grants.empty'])
    fireEvent.click(screen.getByRole('button', { name: en['grants.new'] }))
    fireEvent.change(screen.getByLabelText(en['grants.form.id']), { target: { value: 'lab-2' } })
    fireEvent.change(screen.getByLabelText(en['grants.form.name']), { target: { value: 'Lab two' } })
    fireEvent.change(screen.getByLabelText(en['grants.form.targets']), { target: { value: 'https://10.0.0.9:8443/admin\n*.example.com\n*' } })
    fireEvent.click(screen.getByRole('checkbox', { name: en['grants.action.recon'] }))

    const ignored = (['scheme', 'port', 'path'] as const)
      .map(part => en[`grants.form.targets.ignored.${part}`]).join(en['grants.form.targets.ignored.join'])
    expect(screen.getByText(en['grants.form.targets.normalized'].replace('{host}', '10.0.0.9').replace('{ignored}', ignored))).toBeTruthy()
    expect(screen.getByText(en['grants.form.targets.unrecognized'].replace('{line}', '*'))).toBeTruthy()
    expect(screen.getByPlaceholderText(en['grants.form.targets.placeholder'])).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: en['grants.form.save'] }))

    await waitFor(() => { expect(saveGrant).toHaveBeenCalledTimes(1) })
    const record = saveGrant.mock.calls[0]?.[0]
    expect(record?.targets).toEqual(['10.0.0.9', '*.example.com', '*'])
    expect(record?.window).toBeUndefined()
  })

  it('saves a record with no window as long-lived and fills thirty days on request', async () => {
    const saveGrant = vi.fn(async (_grant: Grant) => {})
    render(<Grants
      useGrantDialogRequest={dialogRequest(0)}
      {...rootSeats(['securityAdmin/saveGrant'])}
      listGrants={async () => listing([])}
      listBackends={async () => [backend('lab-local')]}
      saveGrant={saveGrant}
      removeGrant={async () => {}}
      t={t}
    />)
    await screen.findByText(en['grants.empty'])
    fireEvent.click(screen.getByRole('button', { name: en['grants.new'] }))
    fireEvent.change(screen.getByLabelText(en['grants.form.id']), { target: { value: 'lab-2' } })
    fireEvent.change(screen.getByLabelText(en['grants.form.name']), { target: { value: 'Lab two' } })
    fireEvent.change(screen.getByLabelText(en['grants.form.targets']), { target: { value: '10.0.0.9' } })
    fireEvent.click(screen.getByRole('checkbox', { name: en['grants.action.recon'] }))

    expect(screen.getByText(en['grants.form.window.longLived'])).toBeTruthy()
    expect(screen.getByText(en['grants.form.window.longLivedWarning'])).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: en['grants.form.window.fill30'] }))

    expect(screen.queryByText(en['grants.form.window.longLived'])).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: en['grants.form.save'] }))

    await waitFor(() => { expect(saveGrant).toHaveBeenCalledTimes(1) })
    const record = saveGrant.mock.calls[0]?.[0]
    expect(new Date(record?.window?.from ?? '').getTime()).toBeLessThan(new Date(record?.window?.to ?? '').getTime())
  })

  it('lists a record without a window as long-lived', async () => {
    render(<Grants
      useGrantDialogRequest={dialogRequest(0)}
      {...rootSeats([])}
      listGrants={async () => listing([longLivedGrant('lab-1')])}
      listBackends={async () => [backend('lab-local')]}
      saveGrant={async () => {}}
      removeGrant={async () => {}}
      t={t}
    />)

    expect(await screen.findByText(en['grants.row.window.none'])).toBeTruthy()
  })

  it('calls the records optional under open authorization and drops the warnings a grant carries under strict', async () => {
    render(<Grants
      useGrantDialogRequest={dialogRequest(0)}
      {...rootSeats(['securityAdmin/saveGrant', 'securityAdmin/listBackends'])}
      listGrants={async () => openListing([grant('lab-1', { backends: [] })])}
      listBackends={async () => [backend('lab-local')]}
      saveGrant={async () => {}}
      removeGrant={async () => {}}
      t={t}
    />)
    await screen.findByText('Grant lab-1 (lab-1)')

    expect(screen.getByText(en['grants.title.optional'])).toBeTruthy()
    expect(screen.getByText(en['grants.hint.open'])).toBeTruthy()
    expect(screen.queryByText(en['grants.hint'])).toBeNull()
    expect(screen.getByText(en['grants.row.backends.none.open'])).toBeTruthy()
    expect(screen.queryByText(en['grants.row.backends.none'])).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: en['grants.new'] }))
    expect(screen.getByText(en['grants.form.backendsHint.open'])).toBeTruthy()
    expect(screen.queryByText(en['grants.form.backendsHint'])).toBeNull()
  })

  it('opens a new record when the checkup card raises a request', async () => {
    const props = {
      ...rootSeats(['securityAdmin/saveGrant']),
      listGrants: async () => listing([]),
      listBackends: async () => [backend('lab-local')],
      saveGrant: async () => {},
      removeGrant: async () => {},
      t,
    }
    const { rerender } = render(<Grants {...props} useGrantDialogRequest={dialogRequest(0)} />)
    await screen.findByText(en['grants.empty'])
    expect(screen.queryByRole('dialog')).toBeNull()

    rerender(<Grants {...props} useGrantDialogRequest={dialogRequest(1)} />)

    expect(await screen.findByRole('dialog')).toBeTruthy()
    expect(screen.getByLabelText(en['grants.form.id'])).toBeTruthy()
  })
})

describe('execution host and egress card', () => {
  it('lists the hosts with their egress records', async () => {
    render(<Backends
      {...rootSeats(['securityAdmin/describeEgress', 'securityAdmin/verifyEgress'])}
      listBackends={async () => [backend('jump-1')]}
      describeEgress={async () => [egress('jump-1', 'verified')]}
      verifyEgress={async () => []}
      t={t}
    />)

    expect(await screen.findByText('Host jump-1 (jump-1)')).toBeTruthy()
    expect(screen.getByText(new RegExp(en['backends.egress'].replace('{status}', en['egress.verified'])))).toBeTruthy()
  })

  it('verifies egress again and reads the records again', async () => {
    const describeEgress = vi.fn(async () => [egress('jump-1', 'unknown')])
    const verifyEgress = vi.fn(async () => [egress('jump-1', 'verified')])
    render(<Backends
      {...rootSeats(['securityAdmin/describeEgress', 'securityAdmin/verifyEgress'])}
      listBackends={async () => [backend('jump-1')]}
      describeEgress={describeEgress}
      verifyEgress={verifyEgress}
      t={t}
    />)
    await screen.findByText('Host jump-1 (jump-1)')

    fireEvent.click(screen.getByRole('button', { name: en['backends.verify'] }))

    await waitFor(() => { expect(verifyEgress).toHaveBeenCalledTimes(1) })
    await waitFor(() => { expect(describeEgress).toHaveBeenCalledTimes(2) })
  })

  it('says the egress records may not be read and offers no verification', async () => {
    render(<Backends
      {...rootSeats([])}
      listBackends={async () => [backend('jump-1')]}
      describeEgress={async () => []}
      verifyEgress={async () => []}
      t={t}
    />)

    expect(await screen.findByText(en['backends.egress.denied'])).toBeTruthy()
    expect(screen.queryByRole('button', { name: en['backends.verify'] })).toBeNull()
  })
})

describe('configuration checkup card', () => {
  const ALLOWED: readonly RemoteEndpoint[] = [
    'securityAdmin/preflight', 'securityAdmin/listBackends', 'securityAdmin/listGrants', 'securityAdmin/describeEgress',
    'securityAdmin/describeToolkitConfig', 'securityAdmin/describeEgressConfig', 'securityAdmin/describeBackendConfig',
    'securityAdmin/invalidateEgress', 'securityAdmin/verifyEgress', 'securityAdmin/saveGrant',
  ]

  /** Mount the card over the given reads; every read the options leave out answers its own default. */
  const mount = (options: {
    readonly allowed?: readonly RemoteEndpoint[]
    readonly reports?: readonly PreflightReport[]
    readonly backends?: readonly BackendView[]
    readonly grants?: GrantListingView
    readonly forceFails?: boolean
    /** Answer the grant store under open authorization. */
    readonly open?: boolean
  } = {}): {
    readonly preflight: ReturnType<typeof vi.fn>
    readonly invalidateEgress: ReturnType<typeof vi.fn>
    readonly verifyEgress: ReturnType<typeof vi.fn>
    readonly requestGrantDialog: ReturnType<typeof vi.fn>
  } => {
    const preflightCall = vi.fn(async (force?: boolean) => {
      if (force === true && options.forceFails === true) throw new Error('securityAdmin.preflight failed: security-admin/failed: no toolchain')
      return options.reports ?? [preflight('jump-1')]
    })
    const invalidateEgress = vi.fn(async () => {})
    const verifyEgress = vi.fn(async () => [egress('jump-1', 'verified')])
    const requestGrantDialog = vi.fn()
    render(<Preflight
      {...rootSeats(options.allowed ?? ALLOWED)}
      preflight={preflightCall}
      listBackends={async () => options.backends ?? [backend('jump-1', {
        hops: [{ role: 'final', destination: 'ops', hostKeyPolicy: 'strict', pin: 'SHA256:abc', source: 'config' }],
        ssh: { alias: 'ops', target: 'deploy@10.0.0.9:2222', source: 'config' },
        proxy: {
          entries: [{ id: 'airport-1', endpoint: '127.0.0.1:21000' }],
          wrapper: { program: 'proxychains4', args: ['-f', '/etc/pc/{entry}.conf'] },
          stageEntries: { recon: 'airport-1' },
        },
      })]}
      listGrants={async () => options.open === true ? openListing(options.grants?.grants) : options.grants ?? listing([grant('lab-1', { backends: ['jump-1'] })])}
      describeEgress={async () => [egress('jump-1', 'verified')]}
      describeToolkitConfig={async () => toolkitConfig()}
      describeEgressConfig={async () => egressConfig()}
      describeBackendConfig={async () => backendConfig()}
      invalidateEgress={invalidateEgress}
      verifyEgress={verifyEgress}
      requestGrantDialog={requestGrantDialog}
      t={t}
    />)
    return { preflight: preflightCall, invalidateEgress, verifyEgress, requestGrantDialog }
  }

  /** Open the evidence the four steps sit in front of. */
  const openDetails = async (): Promise<void> => {
    fireEvent.click(await screen.findByRole('button', { name: en['checkup.details'] }))
  }

  it('states every declaration item, where it is configured, and the matrix of one backend', async () => {
    mount()
    await openDetails()

    expect(await screen.findByText(en['checkup.item.backends'])).toBeTruthy()
    expect(screen.getByText(en['checkup.item.tools'])).toBeTruthy()
    expect(screen.getByText(en['checkup.item.egress'])).toBeTruthy()
    expect(screen.getByText(en['checkup.item.concurrency'])).toBeTruthy()
    expect(screen.getByText(en['checkup.where'].replace('{where}', en['checkup.where.backends']))).toBeTruthy()
    expect(screen.getByText(en['checkup.detail.tool'].replace('{name}', 'nmap').replace('{requiredFor}', 'recon'))).toBeTruthy()
    expect(screen.getByText(en['checkup.detail.concurrency'].replace('{limit}', '2'))).toBeTruthy()

    const matrix = screen.getByRole('table', { name: en['checkup.matrix.aria'].replace('{backend}', 'jump-1') })
    expect(within(matrix).getAllByRole('row')).toHaveLength(10)
    expect(within(matrix).getByText(en['checkup.check.toolchain'])).toBeTruthy()
    expect(within(matrix).getByText('not installed: nmap')).toBeTruthy()
    expect(within(matrix).getByText(en['checkup.next'].replace('{next}', en['checkup.next.probe']))).toBeTruthy()
    expect(screen.getAllByText(en['checkup.state.configured']).length).toBeGreaterThan(0)
  })

  it('shows the connection facts of a backend, with the pin and the pool it declares', async () => {
    mount()
    await openDetails()

    expect(await screen.findByText(en['checkup.backend.title'].replace('{label}', 'Host jump-1').replace('{id}', 'jump-1'))).toBeTruthy()
    const hop = en['checkup.backend.hop']
      .replace('{role}', en['checkup.backend.role.final'])
      .replace('{destination}', 'ops')
      .replace('{policy}', 'strict')
      .replace('{pin}', en['checkup.backend.hop.pin'].replace('{pin}', 'SHA256:abc'))
      .replace('{source}', en['checkup.backend.source.config'])
    expect(screen.getByText(hop)).toBeTruthy()
    expect(screen.getByText(en['checkup.backend.ssh'].replace('{alias}', 'ops').replace('{target}', 'deploy@10.0.0.9:2222'))).toBeTruthy()
    expect(screen.getByText(en['checkup.backend.proxy.stage'].replace('{action}', 'recon').replace('{entry}', 'airport-1'))).toBeTruthy()
  })

  it('marks the checks a backend cannot have as not applicable', async () => {
    mount({ backends: [backend('lab', { kind: 'local' })], reports: [preflight('lab')] })
    await openDetails()

    await screen.findByText(en['checkup.item.backends'])
    // A local backend has no host key, no jump chain, no hop, and no helper; it declares no pool either.
    // Five matrix cells and the two checklist rows that repeat the host key and the jump chain.
    expect(screen.getAllByText(en['checkup.state.not-applicable'])).toHaveLength(7)
  })

  it('names a grant that authorizes an undeclared backend and what to do next', async () => {
    mount({ grants: listing([grant('lab-1', { backends: ['ghost'] })]) })
    await openDetails()

    expect(await screen.findByText(en['checkup.item.grant'].replace('{id}', 'lab-1').replace('{name}', 'Grant lab-1'))).toBeTruthy()
    expect(screen.getByText(en['checkup.detail.grant.unknownBackend'].replace('{ids}', 'ghost'))).toBeTruthy()
    expect(screen.getByText(en['checkup.next'].replace('{next}', en['checkup.next.grant.unknownBackend']))).toBeTruthy()
  })

  it('probes again with force, and verifies egress again after dropping the cached record', async () => {
    const reads = mount()
    await screen.findByText(en['checkup.step.probe.title'])

    fireEvent.click(screen.getByRole('button', { name: en['checkup.reprobe'] }))
    await waitFor(() => { expect(reads.preflight).toHaveBeenCalledWith(true) })

    fireEvent.click(screen.getByRole('button', { name: en['checkup.reverify'] }))
    await waitFor(() => { expect(reads.invalidateEgress).toHaveBeenCalledTimes(1) })
    await waitFor(() => { expect(reads.verifyEgress).toHaveBeenCalledTimes(1) })
  })

  it('reports a forced probe that failed', async () => {
    mount({ forceFails: true })
    await screen.findByText(en['checkup.step.probe.title'])

    fireEvent.click(screen.getByRole('button', { name: en['checkup.reprobe'] }))

    expect((await screen.findByRole('alert')).textContent).toContain('security-admin/failed')
  })

  it('says an item may not be read when the session may not call its read', async () => {
    mount({ allowed: [] })
    await openDetails()

    // Four declarations, the authorization records, and the probe reports.
    expect(await screen.findAllByText(en['checkup.detail.denied'])).toHaveLength(6)
  })
  it('shows the four steps and asks the authorization card to open its dialog', async () => {
    const reads = mount()

    expect(await screen.findByText(en['checkup.step.backends.title'])).toBeTruthy()
    expect(screen.getByText(en['checkup.step.tools.title'])).toBeTruthy()
    expect(screen.getByText(en['checkup.step.grants.title'])).toBeTruthy()
    expect(screen.getByText(en['checkup.step.probe.title'])).toBeTruthy()
    expect(screen.getByText(en['checkup.step.backends.body'].replace('{count}', '1'))).toBeTruthy()
    expect(screen.getByText(en['checkup.step.tools.body'].replace('{count}', '1'))).toBeTruthy()
    expect(screen.getByText(en['checkup.step.grants.body'].replace('{count}', '1'))).toBeTruthy()
    expect(screen.getAllByRole('button', { name: en['checkup.step.copy'] })).toHaveLength(2)
    // The evidence stays behind the details disclosure until an operator opens it.
    expect(screen.queryByText(en['checkup.item.backends'])).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: en['checkup.step.openGrants'] }))

    expect(reads.requestGrantDialog).toHaveBeenCalledTimes(1)
  })

  it('walks three steps under open authorization and starts the first probe of a machine that has none', async () => {
    mount({ open: true, reports: [] })
    await screen.findByText(en['checkup.hint.open'])

    expect(screen.getByText(en['checkup.step.backends.title'])).toBeTruthy()
    expect(screen.getByText(en['checkup.step.tools.title'])).toBeTruthy()
    expect(screen.getByText(en['checkup.step.probe.title.open'])).toBeTruthy()
    expect(screen.queryByText(en['checkup.step.grants.title'])).toBeNull()
    expect(screen.queryByText(en['checkup.step.probe.title'])).toBeNull()
    expect(screen.getByRole('button', { name: en['checkup.startProbe'] })).toBeTruthy()
    expect(screen.queryByRole('button', { name: en['checkup.reprobe'] })).toBeNull()
    expect(screen.queryByRole('button', { name: en['checkup.step.openGrants'] })).toBeNull()
  })

  it('offers to probe again under open authorization once a report exists', async () => {
    mount({ open: true })
    await screen.findByText(en['checkup.step.reprobe.title.open'])
    expect(screen.queryByText(en['checkup.step.probe.title.open'])).toBeNull()
    expect(screen.getByRole('button', { name: en['checkup.reprobe'] })).toBeTruthy()
  })

  it('shows the records under open authorization as they stand, without a next step or a call for attention', async () => {
    mount({ open: true, grants: listing([grant('lab-1', { backends: ['ghost'] }), longLivedGrant('lab-2', { backends: [] })]) })
    await openDetails()

    expect(await screen.findByText(en['checkup.detail.grant.unknownBackend.open'].replace('{ids}', 'ghost'))).toBeTruthy()
    expect(screen.getByText(en['checkup.detail.grant.backends.none.open'])).toBeTruthy()
    expect(screen.queryByText(en['checkup.detail.grant.unknownBackend'].replace('{ids}', 'ghost'))).toBeNull()
    expect(screen.queryByText(en['checkup.detail.grant.backends.none'])).toBeNull()
    expect(screen.queryByText(en['checkup.next'].replace('{next}', en['checkup.next.grant.unknownBackend']))).toBeNull()
    expect(screen.queryByText(en['checkup.next'].replace('{next}', en['checkup.next.grant.longLived']))).toBeNull()
    // Each record's own row states its verdict; the probe step may still ask for attention on its own.
    for (const id of ['lab-1', 'lab-2']) {
      expect(screen.getByText(en['checkup.item.grant'].replace('{id}', id).replace('{name}', `Grant ${id}`)).closest('li')?.getAttribute('data-state')).toBe('configured')
    }
  })

  it('needs no record under open authorization and reports the empty store as not applicable', async () => {
    mount({ open: true, grants: listing([]) })
    await openDetails()

    // The empty store is one item that applies to nothing, not a missing configuration.
    expect((await screen.findByText(en['checkup.detail.grants.none.open'])).closest('li')?.getAttribute('data-state')).toBe('not-applicable')
    expect(screen.queryByText(en['checkup.detail.grants.none'])).toBeNull()
    expect(screen.queryByText(en['checkup.next.grants'])).toBeNull()
  })

  it('says the authorization step cannot be opened when the session may not write grants', async () => {
    mount({ allowed: ALLOWED.filter(endpoint => endpoint !== 'securityAdmin/saveGrant') })

    expect(await screen.findByText(en['checkup.step.grantsDenied'])).toBeTruthy()
    expect(screen.queryByRole('button', { name: en['checkup.step.openGrants'] })).toBeNull()
  })

  it('marks a long-lived authorization as needing attention and says what to do', async () => {
    mount({ grants: listing([longLivedGrant('lab-1', { backends: ['jump-1'] })]) })
    await openDetails()

    expect(await screen.findByText(en['checkup.detail.grant.longLived'])).toBeTruthy()
    expect(screen.getByText(en['checkup.next'].replace('{next}', en['checkup.next.grant.longLived']))).toBeTruthy()
  })
})

describe('toolkit card', () => {
  it('lists the cached findings of every backend', async () => {
    render(<Toolkit {...rootSeats()} describeToolkit={async () => [toolchain('jump-1')]} t={t} />)

    expect(await screen.findByText('jump-1')).toBeTruthy()
    expect(screen.getByText(en['toolkit.tools'].replace('{present}', '1').replace('{total}', '2'))).toBeTruthy()
    expect(screen.getByText(/nmap: Present · 7\.94/)).toBeTruthy()
  })

  it('says a backend was never probed', async () => {
    render(<Toolkit {...rootSeats()} describeToolkit={async () => [{ backendId: 'jump-1', toolchain: null }]} t={t} />)
    expect(await screen.findByText(en['toolkit.unprobed'])).toBeTruthy()
  })
})

describe('score card', () => {
  /** The reads and writes one mounted score card answers with. */
  interface ScoreMount {
    readonly listScorePoints: () => Promise<readonly ScoreRule[]>
    readonly saveScorePoint: (point: ScorePointSave) => Promise<ScoreRule>
  }

  /** Mount the card over one score point, with the given writes. */
  const mount = (options: {
    readonly allowed?: readonly RemoteEndpoint[]
    readonly listScorePoints?: () => Promise<readonly ScoreRule[]>
    readonly saveScorePoint?: (point: ScorePointSave) => Promise<ScoreRule>
  } = {}): ScoreMount => {
    const listScorePoints = options.listScorePoints ?? (async () => [scorePoint('server-host')])
    const saveScorePoint = options.saveScorePoint ?? (async () => scorePoint('server-host'))
    render(<Score
      {...rootSeats(options.allowed ?? ['securityAdmin/saveScorePoint'])}
      listScorePoints={listScorePoints}
      saveScorePoint={saveScorePoint}
      getHumanScore={async () => null}
      recordHumanScore={async () => humanScore('lab')}
      listEngagements={undefined}
      t={t}
    />)
    return { listScorePoints, saveScorePoint }
  }

  it('offers no save button and saves a cap the moment the field loses focus', async () => {
    const listScorePoints = vi.fn(async () => [scorePoint('server-host')])
    const saveScorePoint = vi.fn(async () => scorePoint('server-host'))
    mount({ listScorePoints, saveScorePoint })
    await screen.findByDisplayValue('Point server-host')

    expect(within(screen.getByRole('list', { name: en['score.aria'] })).queryAllByRole('button')).toEqual([])
    fireEvent.change(screen.getByLabelText(en['score.cap']), { target: { value: '50' } })
    fireEvent.blur(screen.getByLabelText(en['score.cap']))

    await waitFor(() => { expect(saveScorePoint).toHaveBeenCalledWith({ ruleCode: 'server-host', name: 'Point server-host', cap: 50, enabled: true }) })
    await waitFor(() => { expect(listScorePoints).toHaveBeenCalledTimes(2) })
    expect((await screen.findByRole('status')).textContent).toBe(en['score.saved'])
  })

  it('saves a name when Enter is pressed and nothing when the field is left unchanged', async () => {
    const saveScorePoint = vi.fn(async () => scorePoint('server-host'))
    mount({ saveScorePoint })
    await screen.findByDisplayValue('Point server-host')

    fireEvent.blur(screen.getByLabelText(en['score.name']))
    expect(saveScorePoint).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText(en['score.name']), { target: { value: '  Host  ' } })
    fireEvent.keyDown(screen.getByLabelText(en['score.name']), { key: 'Enter' })

    await waitFor(() => { expect(saveScorePoint).toHaveBeenCalledWith({ ruleCode: 'server-host', name: 'Host', cap: 100, enabled: true }) })
  })

  it('saves the switch the moment it is clicked, once, and refreshes the row', async () => {
    let enabled = true
    let release: (() => void) | undefined
    const listScorePoints = vi.fn(async () => [{ ...scorePoint('server-host'), enabled }])
    const saveScorePoint = vi.fn(async (point: ScorePointSave) => {
      await new Promise<void>((resolve) => { release = resolve })
      enabled = point.enabled === true
      return { ...scorePoint('server-host'), enabled }
    })
    mount({ listScorePoints, saveScorePoint })
    const toggle = await screen.findByRole('switch', { name: `server-host · ${en['score.enabled']}` })

    fireEvent.click(toggle)
    fireEvent.click(toggle)

    expect(saveScorePoint).toHaveBeenCalledTimes(1)
    expect(saveScorePoint).toHaveBeenCalledWith({ ruleCode: 'server-host', name: 'Point server-host', cap: 100, enabled: false })
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    expect((screen.getByRole('status')).textContent).toBe(en['score.saving'])
    release?.()

    await waitFor(() => { expect(listScorePoints).toHaveBeenCalledTimes(2) })
    expect((await screen.findByRole('status')).textContent).toBe(en['score.saved'])
    expect(screen.getByRole('switch', { name: `server-host · ${en['score.enabled']}` }).getAttribute('aria-checked')).toBe('false')
  })

  it('shows the reason the service refused a switch write and puts the switch back', async () => {
    const saveScorePoint = vi.fn(async () => { throw new Error('a disabled score point needs a cap of zero') })
    mount({ saveScorePoint })
    const toggle = await screen.findByRole('switch', { name: `server-host · ${en['score.enabled']}` })

    fireEvent.click(toggle)

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('a disabled score point needs a cap of zero')
    expect(screen.getByRole('switch', { name: `server-host · ${en['score.enabled']}` }).getAttribute('aria-checked')).toBe('true')
  })

  it('puts a refused name back to the stored one', async () => {
    const saveScorePoint = vi.fn(async () => { throw new Error('the name is already taken') })
    mount({ saveScorePoint })
    const name = await screen.findByLabelText(en['score.name'])

    fireEvent.change(name, { target: { value: 'Taken' } })
    fireEvent.blur(name)

    expect((await screen.findByRole('alert')).textContent).toContain('the name is already taken')
    await waitFor(() => { expect(screen.getByDisplayValue('Point server-host')).toBeTruthy() })
  })

  it('says the human score cannot be chosen without the main panel namespace', async () => {
    render(<Score
      {...rootSeats(['securityAdmin/getHumanScore', 'securityAdmin/recordHumanScore'])}
      listScorePoints={async () => []}
      saveScorePoint={async () => scorePoint('server-host')}
      getHumanScore={async () => null}
      recordHumanScore={async () => humanScore('lab')}
      listEngagements={undefined}
      t={t}
    />)
    expect(await screen.findByText(en['score.human.unavailable'])).toBeTruthy()
  })

  it('records a human score for the selected engagement', async () => {
    const recordHumanScore = vi.fn(async (_engagementId: string, _input: HumanScoreWrite) => humanScore('lab'))
    const getHumanScore = vi.fn(async (_engagementId: string) => humanScore('lab'))
    render(<Score
      {...rootSeats(['securityAdmin/getHumanScore', 'securityAdmin/recordHumanScore'])}
      listScorePoints={async () => []}
      saveScorePoint={async () => scorePoint('server-host')}
      getHumanScore={getHumanScore}
      recordHumanScore={recordHumanScore}
      listEngagements={async () => [engagement('lab')]}
      t={t}
    />)

    fireEvent.click(await screen.findByRole('button', { name: en['score.human.select'] }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Engagement lab (lab)' }))
    await waitFor(() => { expect(getHumanScore).toHaveBeenCalledWith('lab') })

    fireEvent.change(screen.getByLabelText(en['score.human.stage.r']), { target: { value: '11' } })
    fireEvent.click(screen.getByRole('button', { name: en['score.human.record'] }))

    await waitFor(() => { expect(recordHumanScore).toHaveBeenCalledTimes(1) })
    expect(recordHumanScore.mock.calls[0]?.[0]).toBe('lab')
    expect(recordHumanScore.mock.calls[0]?.[1]).toMatchObject({ r: 11, s: 20, e: 30, p: 40, o: 50, opsecDeductions: ['OPSEC-1'] })
  })

  it('says the score points may not be changed', async () => {
    const saveScorePoint = vi.fn(async () => scorePoint('server-host'))
    mount({ allowed: [], saveScorePoint })

    expect(await screen.findByText(en['score.writeDenied'])).toBeTruthy()
    const toggle = screen.getByRole('switch', { name: `server-host · ${en['score.enabled']}` })
    expect((toggle as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(toggle)
    expect(saveScorePoint).not.toHaveBeenCalled()
  })
})

describe('knowledge base card', () => {
  it('lists the records the main panel namespace answers', async () => {
    const page: LedgerPage<PocRecord> = { items: [poc('CVE-2026-1')] }
    render(<Knowledge {...rootSeats()} listPocs={async () => page} t={t} />)

    const table = await screen.findByRole('table', { name: en['knowledge.aria'] })
    expect(table.textContent).toContain('CVE-2026-1')
    expect(table.textContent).toContain('nginx')
  })

  it('says the namespace is not mounted', async () => {
    render(<Knowledge {...rootSeats()} listPocs={undefined} t={t} />)
    expect(await screen.findByText(en['knowledge.unavailable'])).toBeTruthy()
  })
})

describe('orchestration page', () => {
  it('titles the page, states what it shows, and renders the unavailable state when the view is not registered', () => {
    const renderSlot = ((_key: string, _owner: object, opts?: { fallback?: ReactNode }): ReactNode =>
      opts?.fallback) as SecurityOrchestrationSectionProps['renderSlot']
    render(<OrchestrationPage renderSlot={renderSlot} t={t} />)

    expect(screen.getByRole('heading', { level: 2, name: en['orchestration.page.title'] })).toBeTruthy()
    expect(screen.getByText(en['orchestration.hint'])).toBeTruthy()
    expect(screen.getByText(en['card.denied'])).toBeTruthy()
  })

  it('renders the registered view in place of the unavailable state', () => {
    const renderSlot = ((key: string, _owner: object, _opts?: { fallback?: ReactNode }): ReactNode =>
      key === 'settings.securityOrchestration.list' ? <p>composition view</p> : null) as SecurityOrchestrationSectionProps['renderSlot']
    render(<OrchestrationPage renderSlot={renderSlot} t={t} />)

    expect(screen.getByText('composition view')).toBeTruthy()
    expect(screen.queryByText(en['card.denied'])).toBeNull()
  })
})

describe('composition view', () => {
  /** The six presets the view shows, in order. */
  const IDS = ['security-research', 'security-recon', 'security-assess', 'security-vuln', 'security-exploit', 'security-internal']

  /** A roster row that declares its copy in the two languages this spec renders. */
  const row = (id: string, index: number): AgentPresetRoster['presets'][number] => ({
    id,
    isDefault: false,
    name: { en: `Preset ${index}`, zh: `预设 ${index}` },
    description: { en: `Description ${index}`, zh: `描述 ${index}` },
  })

  /** The roster of a deployment that declares every preset the view shows. */
  const roster: AgentPresetRoster = { presets: IDS.map(row) }

  /** One preset's declared composition. */
  const composition = (id: string): AgentPresetDocument => ({ agentPreset: id, content: `- id: plugin-of-${id}` })

  /** The section that carries one preset's heading text. */
  const sectionOf = (name: string): HTMLElement => {
    const section = screen.getByRole('heading', { level: 4, name }).closest('section')
    if (!(section instanceof HTMLElement)) throw new Error(`no section carries ${name}`)
    return section
  }

  /** The toggle of one preset's section. */
  const toggleOf = (name: string): HTMLElement => within(sectionOf(name)).getByRole('button')

  it('opens with the six presets collapsed, each behind its own toggle, and no composition text at all', async () => {
    const listPresets = vi.fn(async () => roster)
    const readPreset = vi.fn(async (id: string) => composition(id))
    const { container } = render(<Orchestration listPresets={listPresets} readPreset={readPreset} resolveText={resolveZh} t={t} />)

    expect(await screen.findByText('预设 0')).toBeTruthy()
    expect(listPresets).toHaveBeenCalledTimes(1)
    await waitFor(() => { expect(readPreset.mock.calls.map(call => call[0])).toEqual(IDS) })
    expect(screen.getAllByRole('heading', { level: 4 }).map(heading => heading.textContent)).toEqual(IDS.map((_id, index) => `预设 ${index}`))
    for (const index of IDS.keys()) expect(screen.getByText(`描述 ${index}`)).toBeTruthy()

    // Collapsed: the composition text is neither shown nor rendered, and the toggle is the section's only control.
    expect(container.querySelectorAll('pre')).toHaveLength(0)
    expect(container.querySelectorAll('button')).toHaveLength(6)
    const toggles = screen.getAllByRole('button', { name: en['orchestration.expand'] })
    expect(toggles).toHaveLength(6)
    expect(screen.queryByRole('button', { name: en['orchestration.collapse'] })).toBeNull()
    for (const toggle of toggles) {
      expect(toggle.tagName).toBe('BUTTON')
      expect(toggle.getAttribute('type')).toBe('button')
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
      const body = container.querySelector(`[id="${toggle.getAttribute('aria-controls')}"]`)
      expect(body).toBeTruthy()
      expect(body?.hasAttribute('hidden')).toBe(true)
    }
  })

  it('shows one preset composition while it is expanded, takes it away again, and leaves the other five alone', async () => {
    const { container } = render(<Orchestration
      listPresets={async () => roster}
      readPreset={async id => composition(id)}
      resolveText={resolveZh}
      t={t}
    />)
    await screen.findByText('预设 0')

    fireEvent.click(toggleOf('预设 0'))

    expect(await screen.findByText('- id: plugin-of-security-research')).toBeTruthy()
    expect(container.querySelectorAll('pre')).toHaveLength(1)
    expect(toggleOf('预设 0').getAttribute('aria-expanded')).toBe('true')
    expect(toggleOf('预设 0').textContent).toBe(en['orchestration.collapse'])
    expect(screen.getAllByRole('button', { name: en['orchestration.expand'] })).toHaveLength(5)
    expect(screen.queryByText('- id: plugin-of-security-recon')).toBeNull()

    fireEvent.click(toggleOf('预设 0'))

    expect(screen.queryByText('- id: plugin-of-security-research')).toBeNull()
    expect(container.querySelectorAll('pre')).toHaveLength(0)
    expect(toggleOf('预设 0').getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('button', { name: en['orchestration.collapse'] })).toBeNull()
  })

  it('keeps a keyboard-reachable toggle for every section', async () => {
    render(<Orchestration listPresets={async () => roster} readPreset={async id => composition(id)} resolveText={resolveZh} t={t} />)
    await screen.findByText('预设 0')

    const toggle = toggleOf('预设 2')
    toggle.focus()

    expect(document.activeElement).toBe(toggle)
    expect(toggle.getAttribute('type')).toBe('button')
  })

  it('says a composition is still being read while its section is collapsed', async () => {
    render(<Orchestration
      listPresets={async () => roster}
      readPreset={async () => await new Promise<AgentPresetDocument>(() => {})}
      resolveText={resolveZh}
      t={t}
    />)

    expect(await screen.findByText('预设 0')).toBeTruthy()
    expect(screen.getAllByText(en['card.loading'])).toHaveLength(6)
    expect(screen.getAllByRole('button', { name: en['orchestration.expand'] })).toHaveLength(6)
  })

  it('keeps a preset whose composition cannot be read, shows the reason while collapsed, and leaves the other five alone', async () => {
    const { container } = render(<Orchestration
      listPresets={async () => roster}
      readPreset={async (id) => {
        if (id === 'security-vuln') throw new Error('agentPresets.read failed: agent-preset/not-found: no declaration supplies that identity')
        return composition(id)
      }}
      resolveText={resolveZh}
      t={t}
    />)

    const alerts = await screen.findAllByRole('alert')
    expect(alerts).toHaveLength(1)
    expect(alerts[0]?.textContent).toContain('agent-preset/not-found')
    expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(6)
    expect(screen.getByText('预设 3')).toBeTruthy()

    // The unreadable section expands to no text of its own; its neighbours still answer their own reads.
    fireEvent.click(toggleOf('预设 3'))
    expect(container.querySelectorAll('pre')).toHaveLength(0)
    fireEvent.click(toggleOf('预设 4'))
    expect(await screen.findByText('- id: plugin-of-security-exploit')).toBeTruthy()
    expect(container.querySelectorAll('pre')).toHaveLength(1)
    expect(screen.getAllByRole('alert')).toHaveLength(1)
  })

  it('names a preset the roster does not declare and still reads its composition behind its own toggle', async () => {
    const { container } = render(<Orchestration
      listPresets={async () => ({ presets: roster.presets.filter(entry => entry.id !== 'security-recon') })}
      readPreset={async id => composition(id)}
      resolveText={resolveZh}
      t={t}
    />)

    expect(await screen.findByText('security-recon')).toBeTruthy()
    expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(6)

    fireEvent.click(toggleOf('security-recon'))

    expect(await screen.findByText('- id: plugin-of-security-recon')).toBeTruthy()
    expect(container.querySelectorAll('pre')).toHaveLength(1)
  })

  it('reports a failed roster read and still reads every composition', async () => {
    render(<Orchestration
      listPresets={async (): Promise<AgentPresetRoster> => { throw new Error('agentPresets.list failed: preset/unavailable: no registry') }}
      readPreset={async id => composition(id)}
      resolveText={resolveZh}
      t={t}
    />)

    expect((await screen.findByRole('alert')).textContent).toContain('preset/unavailable')
    expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(6)

    fireEvent.click(toggleOf('security-research'))

    expect(await screen.findByText('- id: plugin-of-security-research')).toBeTruthy()
  })

  it('says the namespace is not mounted', async () => {
    render(<Orchestration listPresets={undefined} readPreset={undefined} resolveText={resolveZh} t={t} />)

    expect(await screen.findByText(en['orchestration.unavailable'])).toBeTruthy()
  })
})

describe('session panel section', () => {
  const mount = (options: {
    readonly preset: string | null | undefined
    readonly describeSessionPreset: SecuritySectionProps['describeSessionPreset']
    readonly catalog?: readonly { readonly id: string }[]
    readonly running?: readonly string[]
  }): { readonly startSecuritySession: ReturnType<typeof vi.fn> } => {
    const startSecuritySession = vi.fn()
    const byId = Object.fromEntries((options.running ?? []).map(id => [id, { running: true }])) as SessionListState['byId']
    render(<Section
      sessionId={'session-1' as SessionId}
      useProjection={projections({ agentPreset: options.preset, subagentCatalog: options.catalog })}
      useSessions={(<S,>(selector: (state: SessionListState) => S): S => selector({ byId } as SessionListState))}
      describeSessionPreset={options.describeSessionPreset}
      startSecuritySession={startSecuritySession}
      t={t}
    />)
    return { startSecuritySession }
  }

  it('warns when the session once selected the security preset and no longer runs it', async () => {
    const view: SessionPresetView = { current: 'standard', header: 'standard', selections: [{ preset: 'security-research', seq: 1 }, { preset: 'standard', seq: 2 }] }
    const { startSecuritySession } = mount({ preset: 'standard', describeSessionPreset: async () => view })

    expect(await screen.findByText(en['section.alert'])).toBeTruthy()
    expect(screen.getByText(en['section.preset'].replace('{preset}', 'standard'))).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en['section.alert.action'] }))
    expect(startSecuritySession).toHaveBeenCalledWith(en['section.alert.prompt'])
  })

  it('warns for the real fallback shape: created under the security preset, one standard selection', async () => {
    const view: SessionPresetView = { current: 'standard', header: 'security-research', selections: [{ preset: 'standard', seq: 3 }] }
    mount({ preset: 'standard', describeSessionPreset: async () => view })

    expect(await screen.findByText(en['section.alert'])).toBeTruthy()
  })

  it('stays silent for a session created under the standard preset with no selection', async () => {
    const view: SessionPresetView = { current: 'standard', header: 'standard', selections: [] }
    mount({ preset: 'standard', describeSessionPreset: async () => view })

    expect(await screen.findByText(en['section.preset'].replace('{preset}', 'standard'))).toBeTruthy()
    await waitFor(() => { expect(screen.queryByText(en['section.alert'])).toBeNull() })
  })

  it('stays silent for a session that never selected the security preset', async () => {
    const view: SessionPresetView = { current: 'standard', header: 'standard', selections: [{ preset: 'standard', seq: 1 }] }
    mount({ preset: 'standard', describeSessionPreset: async () => view })

    expect(await screen.findByText(en['section.preset'].replace('{preset}', 'standard'))).toBeTruthy()
    await waitFor(() => { expect(screen.queryByText(en['section.alert'])).toBeNull() })
  })

  it('stays silent when the stored log cannot be read', async () => {
    mount({
      preset: 'standard',
      describeSessionPreset: async () => { throw new Error('securityAdmin.describeSessionPreset failed: security-admin/unknown-session: no stored session has that id') },
    })

    expect(await screen.findByText(en['section.preset'].replace('{preset}', 'standard'))).toBeTruthy()
    await waitFor(() => { expect(screen.queryByText(en['section.alert'])).toBeNull() })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('counts the active subagents of the session', async () => {
    const view: SessionPresetView = { current: 'security-research', header: 'security-research', selections: [] }
    mount({
      preset: 'security-research',
      describeSessionPreset: async () => view,
      catalog: [{ id: 'child-1' }, { id: 'child-2' }],
      running: ['child-1'],
    })

    expect(await screen.findByText(en['section.subagents'].replace('{active}', '1').replace('{total}', '2'))).toBeTruthy()
  })

  it('reads the stored log once per session id', async () => {
    const describeSessionPreset = vi.fn(async (): Promise<SessionPresetView> => ({ current: 'standard', header: 'standard', selections: [] }))
    mount({ preset: 'standard', describeSessionPreset })
    await screen.findByText(en['section.preset'].replace('{preset}', 'standard'))
    await waitFor(() => { expect(describeSessionPreset).toHaveBeenCalledTimes(1) })
  })
})

describe('environment row', () => {
  const mount = (options: {
    readonly allowed?: readonly RemoteEndpoint[]
    readonly backends?: readonly BackendView[]
    readonly egress?: readonly EgressVerification[]
    readonly grants?: GrantListingView
    readonly toolkit?: readonly ToolkitView[]
    readonly fail?: boolean
  }): void => {
    const fail = options.fail === true
    render(<Row
      {...rootSeats(options.allowed ?? ['securityAdmin/listBackends', 'securityAdmin/describeEgress', 'securityAdmin/listGrants', 'securityAdmin/describeToolkit'])}
      listBackends={async () => { if (fail) throw new Error('failed'); return options.backends ?? [] }}
      describeEgress={async () => options.egress ?? []}
      listGrants={async () => options.grants ?? listing([])}
      describeToolkit={async () => options.toolkit ?? []}
      t={t}
    />)
  }

  it('shows the four facts of a configured deployment', async () => {
    mount({ backends: [backend('jump-1')], egress: [egress('jump-1', 'verified')], grants: listing([grant('lab-1')]), toolkit: [toolchain('jump-1')] })

    const row = await screen.findByText(en['row.label'])
    expect(row.parentElement?.textContent).toContain(en['row.backends'].replace('{count}', '1'))
    expect(row.parentElement?.textContent).toContain(en['row.egress'].replace('{status}', en['egress.verified']))
    expect(row.parentElement?.textContent).toContain(en['row.grants'].replace('{count}', '1'))
    expect(row.parentElement?.textContent).toContain(en['row.tools'].replace('{present}', '1').replace('{total}', '2'))
  })

  it('names open authorization instead of counting the records', async () => {
    mount({ backends: [backend('jump-1')], egress: [egress('jump-1', 'verified')], grants: openListing([grant('lab-1')]), toolkit: [toolchain('jump-1')] })
    const row = await screen.findByText(en['row.label'])
    await waitFor(() => { expect(row.parentElement?.textContent).toContain(en['row.grants.open']) })
    expect(row.parentElement?.textContent).not.toContain(en['row.grants'].replace('{count}', '1'))
  })

  it('shows the unconfigured state for a deployment that declares nothing', async () => {
    mount({})
    const row = await screen.findByText(en['row.label'])
    await waitFor(() => { expect(row.parentElement?.textContent).toContain(en['row.unconfigured']) })
  })

  it('shows the denied state for a fact the session may not read', async () => {
    mount({ allowed: ['securityAdmin/listGrants'], backends: [backend('jump-1')] })
    const row = await screen.findByText(en['row.label'])
    await waitFor(() => { expect(row.parentElement?.textContent).toContain(en['row.denied']) })
  })

  it('shows the failed state for a read that did not answer', async () => {
    mount({ fail: true })
    const row = await screen.findByText(en['row.label'])
    await waitFor(() => { expect(row.parentElement?.textContent).toContain(en['row.failed']) })
  })
})


describe('authorization form logic', () => {
  /** A draft whose fields are all in order; the tests replace one field at a time. */
  const draft = (overrides: Partial<DraftInput> = {}): DraftInput => ({
    id: 'lab-1', name: 'Lab', targets: '10.0.0.5', actions: ['recon'], from: '', to: '', ...overrides,
  })

  it('reads a URL, a host:port pair, and a bracketed address as their host', () => {
    expect(readTargetLine('https://10.0.0.9:8443/admin')).toEqual({
      raw: 'https://10.0.0.9:8443/admin', entry: '10.0.0.9', ignored: ['scheme', 'port', 'path'], host: true,
    })
    expect(readTargetLine('example.com:8080')).toEqual({ raw: 'example.com:8080', entry: 'example.com', ignored: ['port'], host: true })
    expect(readTargetLine('http://user:pw@[2001:db8::1]:22/')).toEqual({
      raw: 'http://user:pw@[2001:db8::1]:22/', entry: '2001:db8::1', ignored: ['scheme', 'userinfo', 'port', 'path', 'brackets'], host: true,
    })
    expect(readTargetLine('  10.0.0.5  ')).toEqual({ raw: '10.0.0.5', entry: '10.0.0.5', ignored: [], host: true })
  })

  it('keeps a wildcard, a CIDR block, and an IPv6 address as they are', () => {
    expect(readTargetLine('*.example.com')).toEqual({ raw: '*.example.com', entry: '*.example.com', ignored: [], host: true })
    expect(readTargetLine('10.0.0.0/8')).toEqual({ raw: '10.0.0.0/8', entry: '10.0.0.0/8', ignored: [], host: true })
    expect(readTargetLine('2001:db8::1')).toEqual({ raw: '2001:db8::1', entry: '2001:db8::1', ignored: [], host: true })
  })

  it('never widens a wildcard into its apex', () => {
    expect(readTargetLine('https://*.example.com:443/a').entry).toBe('*.example.com')
  })

  it('passes a line that names no host through unchanged', () => {
    for (const line of ['*', '/admin', 'https://', 'example.com:abc', '10.0.0.5/33']) {
      expect(readTargetLine(line)).toEqual({ raw: line, entry: line, ignored: [], host: false })
    }
  })

  it('reads the targets field as one entry per non-empty line', () => {
    expect(readTargetLines('10.0.0.5\n\n  example.com:80  \n').map(line => line.entry)).toEqual(['10.0.0.5', 'example.com'])
  })

  it('judges the id, the name, the targets, the actions, and the window', () => {
    expect(validateDraft(draft())).toEqual([])
    expect(validateDraft(draft({ id: '' }))).toEqual([{ field: 'id', key: 'grants.form.id.required' }])
    expect(validateDraft(draft({ id: 'Lab 1' }))).toEqual([{ field: 'id', key: 'grants.form.id.invalid' }])
    expect(validateDraft(draft({ id: '.lab' }))).toEqual([{ field: 'id', key: 'grants.form.id.invalid' }])
    expect(validateDraft(draft({ id: 'a'.repeat(65) }))).toEqual([{ field: 'id', key: 'grants.form.id.invalid' }])
    expect(validateDraft(draft({ name: '  ' }))).toEqual([{ field: 'name', key: 'grants.form.name.required' }])
    expect(validateDraft(draft({ targets: '\n  \n' }))).toEqual([{ field: 'targets', key: 'grants.form.targets.required' }])
    expect(validateDraft(draft({ actions: [] }))).toEqual([{ field: 'actions', key: 'grants.form.actions.required' }])
    expect(validateDraft(draft({ from: '2026-01-01T00:00' }))).toEqual([{ field: 'window', key: 'grants.form.window.half' }])
    expect(validateDraft(draft({ to: '2026-01-01T00:00' }))).toEqual([{ field: 'window', key: 'grants.form.window.half' }])
    expect(validateDraft(draft({ from: 'not a time', to: '2026-01-01T00:00' }))).toEqual([{ field: 'window', key: 'grants.form.window.unparsable' }])
    expect(validateDraft(draft({ from: '2026-12-31T00:00', to: '2026-01-01T00:00' }))).toEqual([{ field: 'window', key: 'grants.form.window.order' }])
    expect(validateDraft(draft({ from: '2026-01-01T00:00', to: '2026-12-31T00:00' }))).toEqual([])
  })

  it('leaves an empty window out of the record and writes a filled one as instants', () => {
    expect(windowOf('', '')).toBeUndefined()
    expect(windowOf('  ', '')).toBeUndefined()
    expect(windowOf('2026-01-01T00:00', '2026-12-31T00:00')).toEqual({
      from: new Date('2026-01-01T00:00').toISOString(), to: new Date('2026-12-31T00:00').toISOString(),
    })
  })

  it('fills thirty days from a given instant', () => {
    const filled = thirtyDayWindow(new Date('2026-03-01T10:00:00.000Z'))
    const days = (Date.parse(filled.to) - Date.parse(filled.from)) / (24 * 60 * 60 * 1000)
    expect(days).toBeGreaterThan(29.9)
    expect(days).toBeLessThan(30.1)
  })
})
