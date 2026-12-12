// @vitest-environment jsdom
/**
 * The Redaction right-column tab over injected Remote doubles: the summary,
 * the request list, the empty state, the note while redaction is off, the hit
 * details of the picked record, a refresh and a session notification that
 * read again, the on-screen Session the reads name, a failed listing, and the
 * denied notice.
 */
import type { ReactNode } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bindSnapshotSelector, makeTranslate } from '@cinlan/clh-client-test-runtime'
import { createSnapshotStore } from '@cinlan/clh-client-store'
import type { SessionId } from '@cinlan/clh-session/types'
import { describeOf, recordOf, summaryOf } from './fixtures.client.ts'
import { DeniedTab, type DeniedTabProps } from '../src/client/DeniedTab.tsx'
import { en, type CinlanRedactionKey } from '../src/client/locales.ts'
import { RedactionTab, type RedactionTabProps } from '../src/client/RedactionTab.tsx'

// The components' props types carry the namespace-bound `t` seat only once the plugin entry merges the key;
// the spec imports the components directly, so it repeats that one-line merge instead of loading the entry.
declare module '@cinlan/clh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    'cinlanRedaction': CinlanRedactionKey
  }
}

const t = makeTranslate(en)

// The aggregate program merges every framework seat of the assembled client; a spec drives only the seats
// its behavior needs, so the tab is narrowed to the props it is rendered with.
type TabProps = Pick<RedactionTabProps, 'sessionId' | 'useActivity' | 'describe' | 'listRequests' | 'getRequest' | 'formatTime' | 't'>
const Tab = RedactionTab as (props: TabProps) => ReactNode
const Denied = DeniedTab as (props: Pick<DeniedTabProps, 't'>) => ReactNode

/** Standard props a right-column page never reads; a read fails loud instead of answering a guessed value. */
const unread = (): never => { throw new Error('the right-column page reads no tab state') }

afterEach(cleanup)

describe('the Redaction right-column tab', () => {
  it('summarizes the session, lists the records, and marks the blocked ones', async () => {
    const listRequests = vi.fn(async () => { return [
      summaryOf('r1', { blocked: 2 }),
      summaryOf('r2', { model: 'deepseek-reasoner', replaced: 0, tookMs: 4 }),
    ] })
    render(<Tab
      sessionId={'session-1' as SessionId}
      useActivity={bindSnapshotSelector(createSnapshotStore(0))}
      describe={async () => { return describeOf({ secrets: true }) }}
      listRequests={listRequests}
      getRequest={unread}
      formatTime={(iso) => { return iso.slice(11, 19) }}
      t={t}
    />)
    expect(await screen.findByText('Requests 2')).toBeTruthy()
    expect(screen.getByText('Replaced 3 occurrences')).toBeTruthy()
    expect(screen.getByText('Blocked 1 times')).toBeTruthy()
    expect(screen.getByText('Rule version abcdef01')).toBeTruthy()
    expect(screen.queryByText(/^Redaction is off/)).toBeNull()
    expect(screen.getByText('Shows at most the latest 50 records.')).toBeTruthy()
    const rows = screen.getAllByRole('row')
    expect(rows).toHaveLength(3)
    expect(rows[1]?.textContent).toContain('10:00:00deepseek-chat2312 msYesDetails')
    expect(rows[2]?.textContent).toContain('10:00:00deepseek-reasoner204 msNoDetails')
    expect(listRequests).toHaveBeenCalledWith('session-1', 50)
  })

  it('shows the empty state and the note while redaction is off', async () => {
    render(<Tab
      sessionId={'session-1' as SessionId}
      useActivity={bindSnapshotSelector(createSnapshotStore(0))}
      describe={async () => { return describeOf() }}
      listRequests={async () => { return [] }}
      getRequest={unread}
      formatTime={(iso) => { return iso }}
      t={t}
    />)
    expect(await screen.findByText('This session holds no redaction record yet.')).toBeTruthy()
    expect(screen.getByText('Rule version abcdef01')).toBeTruthy()
    expect(screen.getByText('Redaction is off. Turn on a master switch or add a keyword in the Redaction section of Settings; records appear here afterwards.')).toBeTruthy()
    expect(screen.getByText('Requests 0')).toBeTruthy()
  })

  it('shows the hit details of the record the person picked', async () => {
    const getRequest = vi.fn(async () => { return recordOf('r1') })
    render(<Tab
      sessionId={'session-1' as SessionId}
      useActivity={bindSnapshotSelector(createSnapshotStore(0))}
      describe={async () => { return describeOf({ secrets: true }) }}
      listRequests={async () => { return [summaryOf('r1')] }}
      getRequest={getRequest}
      formatTime={(iso) => { return iso }}
      t={t}
    />)
    fireEvent.click(await screen.findByRole('button', { name: 'Show the details of this record' }))
    expect(await screen.findByText('messages[1].content[0].text')).toBeTruthy()
    expect(getRequest).toHaveBeenCalledWith('session-1', 'r1')
    const detail = screen.getAllByRole('table', { name: 'Details' })[0] as HTMLElement
    const rows = withinRows(detail)
    expect(rows[1]?.textContent).toContain('API keymessages[1].content[0].texts**51{{API_KEY_9f8e7d6c}}2Block')
    expect(rows[2]?.textContent).toContain('Email addresstools[0].descriptiona**15{{EMAIL_1a2b3c4d}}1Redact')
  })

  it('shows the rewritten text, the shape of each value, and the hit table, for a record with excerpts', async () => {
    const getRequest = vi.fn(async () => {
      return recordOf('r1', {
        excerpts: [{ path: 'messages[1].content[0].text', text: 'Use {{API_KEY_9f8e7d6c}} for the test.' }],
        hits: recordOf('r1').hits.map(hit => ({ ...hit, context: 'Use {{API_KEY_9f8e7d6c}} for' })),
      })
    })
    render(<Tab
      sessionId={'session-1' as SessionId}
      useActivity={bindSnapshotSelector(createSnapshotStore(0))}
      describe={async () => { return describeOf({ secrets: true }) }}
      listRequests={async () => { return [summaryOf('r1')] }}
      getRequest={getRequest}
      formatTime={(iso) => { return iso }}
      t={t}
    />)
    fireEvent.click(await screen.findByRole('button', { name: 'Show the details of this record' }))

    // The rewritten text opens with each placeholder marked.
    const marked = await screen.findByText('{{API_KEY_9f8e7d6c}}')
    expect(marked.tagName).toBe('MARK')
    expect(screen.getByRole('group', { name: 'View' })).toBeTruthy()

    // The value shape keeps the placeholder's place and shows the masked head and the length instead.
    fireEvent.click(screen.getByRole('button', { name: 'Value shape' }))
    expect(screen.queryByText('{{API_KEY_9f8e7d6c}}')).toBeNull()
    expect(screen.getByText('s**…(51)')).toBeTruthy()
    expect(screen.getByText('Each placeholder shows as the masked head and the length of its value; the record holds no value.')).toBeTruthy()

    // The hit table shows, with the rewritten text around the placeholder under the field.
    fireEvent.click(screen.getByRole('button', { name: 'Details' }))
    expect(screen.getAllByRole('table', { name: 'Details' })[0]).toBeTruthy()
    expect(screen.getAllByText('Context')[0]?.parentElement?.textContent).toBe('ContextUse {{API_KEY_9f8e7d6c}} for')
  })

  it('offers the hit table only for a record written before excerpts', async () => {
    render(<Tab
      sessionId={'session-1' as SessionId}
      useActivity={bindSnapshotSelector(createSnapshotStore(0))}
      describe={async () => { return describeOf({ secrets: true }) }}
      listRequests={async () => { return [summaryOf('r1')] }}
      getRequest={async () => { return recordOf('r1') }}
      formatTime={(iso) => { return iso }}
      t={t}
    />)
    fireEvent.click(await screen.findByRole('button', { name: 'Show the details of this record' }))
    expect(await screen.findByText('messages[1].content[0].text')).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'View' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Value shape' })).toBeNull()
  })

  it('reads again on refresh and on a session notification, and follows the on-screen Session', async () => {
    const activity = createSnapshotStore(0)
    const listRequests = vi.fn(async () => { return [summaryOf('r1')] })
    const view = (sessionId: string): TabProps => ({
      sessionId: sessionId as SessionId,
      useActivity: bindSnapshotSelector(activity),
      describe: async () => { return describeOf({ secrets: true }) },
      listRequests,
      getRequest: unread,
      formatTime: (iso) => { return iso },
      t,
    })
    const screen1 = render(<Tab {...view('session-1')} />)
    await screen.findByText('Requests 1')
    expect(listRequests).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    await waitFor(() => { expect(listRequests).toHaveBeenCalledTimes(2) })
    await act(async () => { activity.set(1) })
    await waitFor(() => { expect(listRequests).toHaveBeenCalledTimes(3) })
    screen1.rerender(<Tab {...view('session-2')} />)
    await waitFor(() => { expect(listRequests).toHaveBeenLastCalledWith('session-2', 50) })
  })

  it('reports a failed listing and a record without details', async () => {
    render(<Tab
      sessionId={'session-1' as SessionId}
      useActivity={bindSnapshotSelector(createSnapshotStore(0))}
      describe={async () => { throw new Error('offline') }}
      listRequests={async () => { throw new Error('log unreadable') }}
      getRequest={async () => { return { ...recordOf('r1'), hits: [] } }}
      formatTime={(iso) => { return iso }}
      t={t}
    />)
    expect(await screen.findByText('Read failed: log unreadable')).toBeTruthy()
    expect(screen.getByText('Read failed: offline')).toBeTruthy()
    cleanup()
    render(<Tab
      sessionId={'session-1' as SessionId}
      useActivity={bindSnapshotSelector(createSnapshotStore(0))}
      describe={async () => { return describeOf({ secrets: true }) }}
      listRequests={async () => { return [summaryOf('r1')] }}
      getRequest={async () => { return { ...recordOf('r1'), hits: [] } }}
      formatTime={(iso) => { return iso }}
      t={t}
    />)
    fireEvent.click(await screen.findByRole('button', { name: 'Show the details of this record' }))
    expect(await screen.findByText('This record holds no detail.')).toBeTruthy()
  })

  it('states that the session may not read the records', () => {
    render(<Denied t={t} />)
    expect(screen.getByText('This session may not read the redaction records.')).toBeTruthy()
  })
})

/** The rows of one table. */
function withinRows(table: HTMLElement): readonly HTMLElement[] {
  return [...table.querySelectorAll('tr')]
}
