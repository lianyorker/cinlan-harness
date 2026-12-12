/**
 * One model tool that records every call it executes, so a test can read the
 * arguments the loop really passed after placeholder restoration.
 */
import type { Context } from '@cinlan/cordis'
import { defineContentToolFixture } from '@cinlan/clh-tool-testkit'

/** Arguments of every call the tool executed. */
export interface FakeToolHandle {
  readonly calls: Record<string, unknown>[]
}

/** Register a tool named `ping` whose only argument is a free-text note. */
export function installFakeTool(ctx: Context, handle: FakeToolHandle): void {
  ctx.effect(() => ctx.tools.register(defineContentToolFixture({
    name: 'ping',
    description: 'Record one note.',
    parameters: { note: { type: 'string', required: true } },
    async execute(args) {
      handle.calls.push(args)
      return [{ type: 'text', text: 'recorded' }]
    },
  })), 'cinlan-redaction-test.ping')
}
