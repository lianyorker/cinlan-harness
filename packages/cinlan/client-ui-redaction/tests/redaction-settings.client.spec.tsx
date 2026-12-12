// @vitest-environment jsdom
/**
 * The Redaction settings page over injected Remote doubles: the off and on
 * states with the seven-day totals, a switch that saves at once under the
 * revision the page read, the saving state, a refused rule that stays typed
 * with the service's reason, a revision conflict that reads the settings
 * again, the keyword list, one category switch and one per-kind action, the
 * preview, and the read-only page without the write access.
 */
import type { ReactNode } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeTranslate } from '@cinlan/clh-client-test-runtime'
import type { RedactionSettingChange, RedactionSettings, RedactionUpdateResult } from '@cinlan/clh-cinlan-redaction/types'
import { PREVIEW, describeOf, settingsOf, updateOf } from './fixtures.client.ts'
import { RedactionCallError, type RedactionFailure, type RedactionSettingsInjected } from '../src/client/definition.ts'
import { en, type CinlanRedactionKey } from '../src/client/locales.ts'
import { RedactionSettingsSection, type RedactionSettingsSectionProps } from '../src/client/RedactionSettingsSection.tsx'

// The components' props types carry the namespace-bound `t` seat only once the plugin entry merges the key;
// the spec imports the components directly, so it repeats that one-line merge instead of loading the entry.
declare module '@cinlan/clh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    'cinlanRedaction': CinlanRedactionKey
  }
}

const t = makeTranslate(en)

// The aggregate program merges every framework seat of the assembled client; a spec drives only the seats
// its behavior needs, so the page is narrowed to the props it is rendered with.
type PageProps = Pick<RedactionSettingsSectionProps, 'describe' | 'update' | 'preview' | 'useRemoteAccess' | 't'>
const Page = RedactionSettingsSection as (props: PageProps) => ReactNode

/** A write that settles only when the test resolves it. */
function deferred() {
  let resolve!: (value: RedactionUpdateResult) => void
  const promise = new Promise<RedactionUpdateResult>((res) => { resolve = res })
  return { promise, resolve }
}

/** The page with the access seat answering from `canUpdate`. */
function mountPage(props: Omit<PageProps, 'useRemoteAccess' | 't'>, canUpdate = true): void {
  render(<Page {...props} useRemoteAccess={() => { return canUpdate }} t={t} />)
}

/** A refused write of the given failure. */
const refusing = (failure: RedactionFailure): RedactionSettingsInjected['update'] =>
  vi.fn(async (): Promise<RedactionUpdateResult> => { throw new RedactionCallError(failure, 'refused by the service') })

afterEach(cleanup)

describe('the Redaction settings page', () => {
  it('shows the off state, the rule version, the key state, and the seven-day totals', async () => {
    mountPage({ describe: async () => { return describeOf() }, update: vi.fn(), preview: vi.fn() })
    expect(await screen.findByText('Redaction is off')).toBeTruthy()
    expect(screen.getByText('Rule version abcdef01')).toBeTruthy()
    expect(screen.getByText('Placeholder key is ready')).toBeTruthy()
    expect(screen.getByText('Last 7 days: Requests 3 · Replaced 5 · Warned 1 · Blocked 2')).toBeTruthy()
  })

  it('shows the on state once a master switch is on', async () => {
    mountPage({ describe: async () => { return describeOf({ secrets: true }) }, update: vi.fn(), preview: vi.fn() })
    expect(await screen.findByText('Redaction is on')).toBeTruthy()
  })

  it('saves a switch the moment it is toggled, under the revision the page read', async () => {
    const update = vi.fn(async (_changes: readonly RedactionSettingChange[]) => { return updateOf(settingsOf({ secrets: true })) })
    mountPage({ describe: async () => { return describeOf() }, update, preview: vi.fn() })
    const toggle = await screen.findByRole('switch', { name: 'Secrets' })
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(toggle)
    await waitFor(() => { expect(update).toHaveBeenCalledTimes(1) })
    expect(update).toHaveBeenCalledWith([{ path: ['secrets'], value: true }], 4)
    expect(await screen.findByText('Saved')).toBeTruthy()
    expect(screen.getByRole('switch', { name: 'Secrets' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByText('Rule version ffff0000')).toBeTruthy()
  })

  it('shows the saving state and takes no second write while one is in flight', async () => {
    const write = deferred()
    const update = vi.fn((_changes: readonly RedactionSettingChange[], _revision: number) => { return write.promise })
    mountPage({ describe: async () => { return describeOf() }, update, preview: vi.fn() })
    fireEvent.click(await screen.findByRole('switch', { name: 'Personal data' }))
    expect(await screen.findByText('Saving…')).toBeTruthy()
    const other = screen.getByRole('switch', { name: 'Secrets' })
    expect((other as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(other)
    expect(update).toHaveBeenCalledTimes(1)
    await act(async () => { write.resolve(updateOf(settingsOf({ personal: true }))) })
    expect(await screen.findByText('Saved')).toBeTruthy()
    expect(screen.getByRole('switch', { name: 'Secrets' })).toHaveProperty('disabled', false)
  })

  it('keeps the typed rule and shows the service reason when the rule is refused', async () => {
    const reason = 'the regular expression of kind "acme" does not compile'
    const update = vi.fn(async (): Promise<RedactionUpdateResult> => { throw new RedactionCallError('invalid', reason) })
    mountPage({ describe: async () => { return describeOf() }, update, preview: vi.fn() })
    await screen.findByText('Redaction is off')
    fireEvent.click(screen.getByRole('button', { name: 'Add a rule' }))
    fireEvent.change(screen.getByLabelText('Regular expression'), { target: { value: '[' } })
    expect(screen.getByText('Fill in the kind name first; the rule is saved only then.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Kind name'), { target: { value: 'acme' } })
    expect(screen.queryByText('Fill in the kind name first; the rule is saved only then.')).toBeNull()
    fireEvent.blur(screen.getByLabelText('Regular expression'))
    await waitFor(() => { expect(update).toHaveBeenCalledTimes(1) })
    expect(update).toHaveBeenCalledWith([{ path: ['rules'], value: [{ kind: 'acme', regex: '[' }] }], 4)
    expect(await screen.findByText('The save was refused: ' + reason)).toBeTruthy()
    expect(screen.getByLabelText('Regular expression')).toHaveProperty('value', '[')
    expect(screen.getByLabelText('Kind name')).toHaveProperty('value', 'acme')
  })

  it('reads the settings again and says so when another write moved the revision', async () => {
    const describe = vi.fn(async () => { return describeOf() })
    mountPage({ describe, update: refusing('conflict'), preview: vi.fn() })
    fireEvent.click(await screen.findByRole('switch', { name: 'Secrets' }))
    expect(await screen.findByText('The settings changed elsewhere and were read again. Apply the change once more.')).toBeTruthy()
    expect(describe).toHaveBeenCalledTimes(2)
  })

  it('reports a refused write of another kind and a failed read with the service message', async () => {
    mountPage({ describe: async () => { return describeOf() }, update: refusing('failed'), preview: vi.fn() })
    fireEvent.click(await screen.findByRole('switch', { name: 'Secrets' }))
    expect(await screen.findByText('Save failed: refused by the service')).toBeTruthy()
    cleanup()
    mountPage({ describe: async () => { throw new Error('offline') }, update: vi.fn(), preview: vi.fn() })
    expect(await screen.findByText('Read failed: offline')).toBeTruthy()
  })

  it('saves a keyword on Enter and an exception when its field loses focus', async () => {
    // The service answers with the list it was asked to store, as the Host does.
    const update = vi.fn(async ([change]: readonly RedactionSettingChange[]) => {
      const stored = change?.path[0] === 'words' ? { words: ['cobra'] } : { allow: ['noreply@example.com'] }
      return updateOf(settingsOf(stored))
    })
    mountPage({ describe: async () => { return describeOf() }, update, preview: vi.fn() })
    await screen.findByText('Redaction is off')
    fireEvent.click(screen.getByRole('button', { name: 'Add a keyword' }))
    fireEvent.change(screen.getByLabelText('Add a keyword'), { target: { value: ' cobra ' } })
    fireEvent.keyDown(screen.getByLabelText('Keyword 1'), { key: 'Enter' })
    await waitFor(() => { expect(update).toHaveBeenCalledWith([{ path: ['words'], value: ['cobra'] }], 4) })
    // The stored entry replaces what was typed, without its surrounding whitespace.
    await waitFor(() => { expect(screen.getByLabelText('Keyword 1')).toHaveProperty('value', 'cobra') })
    expect(screen.queryByLabelText('Add a keyword')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Add an exception' }))
    fireEvent.change(screen.getByLabelText('Add an exception'), { target: { value: 'noreply@example.com' } })
    fireEvent.blur(screen.getByLabelText('Exception 1'))
    await waitFor(() => { expect(update).toHaveBeenCalledWith([{ path: ['allow'], value: ['noreply@example.com'] }], 5) })
  })

  it('removes an entry of a stored list', async () => {
    const update = vi.fn(async () => { return updateOf(settingsOf({ words: ['second'] })) })
    mountPage({ describe: async () => { return describeOf({ words: ['first', 'second'] }) }, update, preview: vi.fn() })
    await screen.findByRole('switch', { name: 'Secrets' })
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0] as HTMLElement)
    await waitFor(() => { expect(update).toHaveBeenCalledWith([{ path: ['words'], value: ['second'] }], 4) })
  })

  it('switches one category and writes the whole action object for one kind', async () => {
    const stored: Partial<RedactionSettings> = { personal: true, actions: { EMAIL: 'warn' } }
    const update = vi.fn(async () => { return updateOf(settingsOf(stored)) })
    mountPage({ describe: async () => { return describeOf(stored) }, update, preview: vi.fn() })
    fireEvent.click(await screen.findByRole('switch', { name: 'Email address' }))
    await waitFor(() => { expect(update).toHaveBeenCalledWith([{ path: ['kinds', 'EMAIL'], value: true }], 4) })
    expect(screen.getAllByText('Often misjudged in penetration-testing sessions; off by default.')).toHaveLength(2)
    await waitFor(() => { expect(screen.getByRole('button', { name: 'Action for PRIVATE_KEY' })).toBeTruthy() })
    fireEvent.click(screen.getByRole('button', { name: 'Action for PRIVATE_KEY' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Block' }))
    await waitFor(() => { expect(update).toHaveBeenCalledWith([{ path: ['actions'], value: { EMAIL: 'warn', PRIVATE_KEY: 'block' } }], 5) })
  })

  it('shows the rewritten text and one row per value of the preview', async () => {
    const preview = vi.fn(async (text: string) => { return { ...PREVIEW, text: PREVIEW.text + ' ' + text } })
    mountPage({ describe: async () => { return describeOf() }, update: vi.fn(), preview })
    fireEvent.change(screen.getByPlaceholderText('Text to check'), { target: { value: 'a@b.co' } })
    fireEvent.click(screen.getByRole('button', { name: 'Try' }))
    expect(await screen.findByText('Write to {{EMAIL_1a2b3c4d}}. a@b.co')).toBeTruthy()
    expect(preview).toHaveBeenCalledWith('a@b.co')
    expect(screen.getByText('Replaced 1 occurrences')).toBeTruthy()
    expect(screen.getByText('{{EMAIL_1a2b3c4d}}')).toBeTruthy()
    expect(screen.getByText('{{WORD_5e6f7a8b}}')).toBeTruthy()
    expect(screen.getByText('Warn only')).toBeTruthy()
  })

  it('is read-only without the access to write the settings', async () => {
    const update = vi.fn()
    mountPage({ describe: async () => { return describeOf() }, update, preview: vi.fn() }, false)
    const toggle = await screen.findByRole('switch', { name: 'Secrets' })
    expect((toggle as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('This session may not change the redaction settings; everything here is read-only.')).toBeTruthy()
  })
})
