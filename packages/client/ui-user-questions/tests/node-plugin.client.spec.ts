import SessionProjectionRegistry from '@cinlan/clh-session-projection'
import * as NativeToolRegistry from '@cinlan/clh-tool-registry-native'
import { Context } from '@cinlan/cordis'
import { afterEach, describe, expect, it } from 'vitest'
import ToolRuntime from '@cinlan/clh-tools'
import SystemPrompt from '@cinlan/clh-system-prompt'
import UserQuestionService from '@cinlan/clh-user-questions'
import { apply } from '../src/index.ts'

let ctx: Context | undefined

afterEach(async () => {
  await ctx?.fiber.dispose()
  ctx = undefined
})

describe('ui-user-questions node plugin', () => {
  it('mounts no model-facing tool', async () => {
    ctx = new Context()
    await ctx.plugin(SessionProjectionRegistry)
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(NativeToolRegistry)
    await ctx.plugin(UserQuestionService)

    await ctx.plugin({ apply }).await()

    // Host UI registration must leave each preset's model-facing tool list intact.
    expect(ctx.tools.get('ask_user_question')).toBeUndefined()
  })
})
