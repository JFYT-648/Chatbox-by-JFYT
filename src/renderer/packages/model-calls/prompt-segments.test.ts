import {
  buildAgentPersonaPrompt,
  buildAgentPersonaSegments,
  buildSoulSection,
  buildSoulSegments,
} from '@shared/agent-persona/prompt'
import { joinPromptSegments, mergeAdjacentPromptSegments } from '@shared/prompt-segments'
import type { Message } from '@shared/types'
import { getMessageText } from '@shared/utils/message'
import { describe, expect, test } from 'vitest'
import {
  buildModelSystemPrompt,
  buildModelSystemPromptSegments,
  injectModelSystemPrompt,
  withSessionSystemMessageSegments,
} from './message-utils'

/**
 * 「预览完整提示词」的立身之本:段数组 join 出来的字节必须**就是**真正发出去的那一份。
 *
 * 所以这里的判据不是"我手算的期望字符串",而是**真实函数产出的字符串** ——
 * 复刻逻辑一旦漂移(多一个换行、少一次 trimEnd),这些用例立刻失败。
 */

const conversationStartedAt = new Date('2026-09-20T02:10:00.000Z').getTime()
const promptOptions = { conversationStartedAt, conversationStartUtcOffsetMinutes: 480 }

function systemMessage(text: string): Message {
  return { id: 'sys-1', role: 'system', timestamp: conversationStartedAt, contentParts: [{ type: 'text', text }] }
}

describe('buildModelSystemPromptSegments', () => {
  test('join 出的一定就是 buildModelSystemPrompt 的返回值', () => {
    for (const includeDefaultMetadata of [true, false]) {
      const options = { ...promptOptions, includeDefaultMetadata }
      const segments = buildModelSystemPromptSegments('deepseek-v4-flash', 'INSTRUCTIONS', options)
      expect(joinPromptSegments(segments)).toBe(buildModelSystemPrompt('deepseek-v4-flash', 'INSTRUCTIONS', options))
    }
  })

  test('元数据开着时分成"指令 + 元数据"两段,关掉时只剩指令段', () => {
    const on = buildModelSystemPromptSegments('m', 'INSTRUCTIONS', { ...promptOptions, includeDefaultMetadata: true })
    expect(on.map((segment) => segment.kind)).toEqual(['tool-instructions', 'runtime-metadata'])
    // 外壳前缀算在指令段里,不单独成段(否则预览里会出现一条只有前缀的噪音)。
    expect(on[0].text.startsWith('Additional info for this conversation: INSTRUCTIONS')).toBe(true)
    expect(on[1].text.startsWith('\n\n## Runtime')).toBe(true)

    const off = buildModelSystemPromptSegments('m', 'INSTRUCTIONS', { ...promptOptions, includeDefaultMetadata: false })
    expect(off.map((segment) => segment.kind)).toEqual(['tool-instructions'])
    expect(joinPromptSegments(off)).toBe('INSTRUCTIONS')
  })
})

describe('withSessionSystemMessageSegments', () => {
  test('join 结果等于真实注入后那条 system 消息的文本', () => {
    const messages = [
      systemMessage('COPILOT PROMPT'),
      { id: 'u1', role: 'user' as const, timestamp: 1, contentParts: [] },
    ]
    const instructionSegments = buildModelSystemPromptSegments('m', 'INSTRUCTIONS', promptOptions)
    const systemPrompt = joinPromptSegments(instructionSegments)

    const injected = injectModelSystemPrompt('m', messages, 'INSTRUCTIONS', 'system', systemPrompt)
    const injectedText = getMessageText(injected[0])

    const preview = withSessionSystemMessageSegments(messages, instructionSegments, systemPrompt)
    expect(joinPromptSegments(preview)).toBe(injectedText)
    expect(preview[0]).toMatchObject({ kind: 'copilot-prompt', text: 'COPILOT PROMPT' })
  })

  test('会话里没有 system 消息时,不凭空造一条搭档段', () => {
    const messages: Message[] = [{ id: 'u1', role: 'user', timestamp: 1, contentParts: [] }]
    const instructionSegments = buildModelSystemPromptSegments('m', 'INSTRUCTIONS', promptOptions)
    const systemPrompt = joinPromptSegments(instructionSegments)

    const injected = injectModelSystemPrompt('m', messages, 'INSTRUCTIONS', 'system', systemPrompt)
    const preview = withSessionSystemMessageSegments(messages, instructionSegments, systemPrompt)

    expect(preview.map((segment) => segment.kind)).toEqual(['tool-instructions', 'runtime-metadata'])
    expect(joinPromptSegments(preview)).toBe(getMessageText(injected[0]))
  })

  test('调用方指令带尾随空白时,复刻注入器的 trimEnd', () => {
    const messages = [systemMessage('COPILOT PROMPT')]
    const instructionSegments = buildModelSystemPromptSegments('m', 'INSTRUCTIONS\n\n', {
      includeDefaultMetadata: false,
    })
    const systemPrompt = joinPromptSegments(instructionSegments)

    // 注入器写的是 `existingText + '\n\n' + systemPrompt.trimEnd()`
    const injected = injectModelSystemPrompt('m', messages, 'INSTRUCTIONS\n\n', 'system', systemPrompt)
    const preview = withSessionSystemMessageSegments(messages, instructionSegments, systemPrompt)

    expect(systemPrompt.endsWith('\n\n')).toBe(true)
    expect(joinPromptSegments(preview)).toBe(getMessageText(injected[0]))
    expect(joinPromptSegments(preview).endsWith('\n\n')).toBe(false)
  })
})

describe('agent persona segments', () => {
  const options = {
    soul: 'Be terse.',
    memories: [],
    platformType: 'desktop' as const,
    os: 'Windows',
  }

  test('join 出的一定就是 buildAgentPersonaPrompt / buildSoulSection 的返回值', () => {
    for (const copilotPersona of [undefined, 'Always answer in haiku.']) {
      expect(joinPromptSegments(buildAgentPersonaSegments({ ...options, copilotPersona }))).toBe(
        buildAgentPersonaPrompt({ ...options, copilotPersona })
      )
      expect(joinPromptSegments(buildSoulSegments(options.soul, copilotPersona))).toBe(
        buildSoulSection(options.soul, copilotPersona)
      )
    }
  })

  test('搭档提示词单独成段 —— 否则预览里看不出"Soul 里哪一段是搭档加的"', () => {
    const withCopilot = buildAgentPersonaSegments({ ...options, copilotPersona: 'Always answer in haiku.' })
    expect(withCopilot.map((segment) => segment.kind)).toEqual([
      'agent-identity',
      'soul',
      'copilot-prompt',
      'soul',
      'memories',
    ])
    const overlay = withCopilot.find((segment) => segment.kind === 'copilot-prompt')
    expect(overlay?.text).toContain('Always answer in haiku.')

    const withoutCopilot = buildAgentPersonaSegments({ ...options, copilotPersona: undefined })
    expect(withoutCopilot.some((segment) => segment.kind === 'copilot-prompt')).toBe(false)
  })

  test('身份句与 ## Soul 之间原本就有的两个换行没丢', () => {
    const segments = buildAgentPersonaSegments({ ...options, copilotPersona: undefined })
    // 身份句后面一个换行 + Soul 模板自身的首行空行 = 两个。少一个都会改变真实字节。
    expect(segments[1].text.startsWith('\n\n## Soul')).toBe(true)
  })
})

describe('mergeAdjacentPromptSegments', () => {
  test('相邻同来源段合并,且不改变字节', () => {
    const segments = [
      { kind: 'soul' as const, text: 'A' },
      { kind: 'soul' as const, text: 'B' },
      { kind: 'memories' as const, text: 'C' },
      { kind: 'soul' as const, text: 'D' },
    ]
    const merged = mergeAdjacentPromptSegments(segments)

    expect(merged.map((segment) => segment.kind)).toEqual(['soul', 'memories', 'soul'])
    expect(joinPromptSegments(merged)).toBe('ABCD')
  })

  test('搭档 overlay 夹在两段 Soul 中间时,它们不相邻 —— 就不该被合并', () => {
    // 这个顺序本身有信息量:它说明"搭档提示词是插在 Soul 里面的",预览要如实呈现。
    const segments = buildAgentPersonaSegments({
      soul: 'Be terse.',
      memories: [],
      platformType: 'desktop',
      os: 'Windows',
      copilotPersona: 'Always answer in haiku.',
    })
    const merged = mergeAdjacentPromptSegments(segments)

    expect(merged.map((segment) => segment.kind)).toEqual([
      'agent-identity',
      'soul',
      'copilot-prompt',
      'soul',
      'memories',
    ])
    expect(joinPromptSegments(merged)).toBe(joinPromptSegments(segments))
  })
})
