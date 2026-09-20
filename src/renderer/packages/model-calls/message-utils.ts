import { joinPromptSegments, type PromptSegment } from '@shared/prompt-segments'
import type { Message } from '@shared/types'
import { formatTimestampWithZone, SYSTEM_REMINDER_PROMPT_INSTRUCTION } from '@shared/utils/system-reminder'
import type { ModelMessage } from 'ai'
import dayjs from 'dayjs'
import { createModelDependencies } from '@/adapters'
import {
  type ConvertToModelMessagesOptions,
  convertToModelMessages as sharedConvertToModelMessages,
} from '../../../shared/services/model-message-converter'
import { cloneMessage, getMessageText } from '../../../shared/utils/message'

/**
 * Convert internal `Message[]` into AI SDK `ModelMessage[]`.
 *
 * Thin renderer wrapper over the shared converter: it resolves the renderer's
 * `ModelDependencies` image storage and injects it as the `resolveImage` seam.
 * The actual conversion logic lives in `@shared/services/model-message-converter`
 * and is shared with the native chat engine.
 */
export async function convertToModelMessages(
  messages: Message[],
  options?: ConvertToModelMessagesOptions
): Promise<ModelMessage[]> {
  const dependencies = await createModelDependencies()
  return sharedConvertToModelMessages(messages, (storageKey) => dependencies.storage.getImage(storageKey), options)
}

export interface ModelSystemPromptMetadataOptions {
  /**
   * Freeze the runtime timestamp line to the conversation's start instead of
   * "now". A timestamp that moves mid-conversation rewrites the system prompt
   * and invalidates the provider prompt-cache prefix on every request. The
   * frozen anchor can afford minute precision + timezone; the live clock rides
   * the ephemeral tail `<system-reminder>` instead (see agent-harness).
   */
  conversationStartedAt?: number
  /**
   * Frozen device UTC offset (minutes east of UTC) captured with the snapshot.
   * Keeps the line byte-stable across device timezone changes; when absent the
   * offset is derived from the anchor instant under the current device zone.
   */
  conversationStartUtcOffsetMinutes?: number
  /**
   * Mirrors the session's "Inject default metadata" switch. When `false` the
   * whole runtime block is omitted — wrapper text, `## Runtime` fields, and the
   * `<system-reminder>` semantics sentence — so the system prompt is exactly the
   * caller's own instructions and nothing else. Defaults to `true`.
   */
  includeDefaultMetadata?: boolean
}

/**
 * `buildModelSystemPrompt` 的分段版:预览要按来源标注,所以拼接过程本身产出段数组,
 * 再由 `joinPromptSegments` 拼成那个字符串。**单一实现** —— 不存在"预览用的另一份拼法"。
 */
export function buildModelSystemPromptSegments(
  model: string,
  additionalInfo: string,
  options?: ModelSystemPromptMetadataOptions
): PromptSegment[] {
  // Off means off: no wrapper, no model/timestamp lines, no reminder semantics.
  // Emitting an empty-but-present "Additional info for this conversation:" shell
  // was the bug reported in chatboxai/chatbox#3929 — the switch looked inert
  // because the surrounding text survived it.
  if (options?.includeDefaultMetadata === false) {
    return [{ kind: 'tool-instructions', text: additionalInfo }]
  }
  const startedAt = formatTimestampWithZone(
    options?.conversationStartedAt ?? Date.now(),
    options?.conversationStartUtcOffsetMinutes
  )
  return [
    // 外壳前缀 "Additional info for this conversation: " 直接贴在调用方指令前面,
    // 所以它算指令段的前导,不单独成段 —— 否则预览里会出现一条只有前缀的噪音条目。
    { kind: 'tool-instructions', text: `Additional info for this conversation: ${additionalInfo}` },
    {
      kind: 'runtime-metadata',
      text: `\n\n## Runtime\nCurrent model: ${model}\nConversation started: ${startedAt}\n${SYSTEM_REMINDER_PROMPT_INSTRUCTION}`,
    },
  ]
}

export function buildModelSystemPrompt(
  model: string,
  additionalInfo: string,
  options?: ModelSystemPromptMetadataOptions
): string {
  return joinPromptSegments(buildModelSystemPromptSegments(model, additionalInfo, options))
}

/**
 * 在 system prompt 中注入模型信息
 * @param model
 * @param messages
 * @returns
 */
export function injectModelSystemPrompt(
  model: string,
  messages: Message[],
  additionalInfo: string,
  role: 'system' | 'user' = 'system',
  systemPrompt = buildModelSystemPrompt(model, additionalInfo)
) {
  let hasInjected = false
  const injectedMessages = messages.map((m) => {
    if (m.role === role && !hasInjected) {
      m = cloneMessage(m) // 复制，防止原始数据在其他地方被直接渲染使用
      // Metadata goes BELOW the session's own prompt: stable content keeps the
      // byte-0 position and the volatile model/date block sits last, so the
      // prompt-cache prefix survives model switches and day rollovers.
      const existingText = getMessageText(m)
      const injectedText = existingText ? `${existingText}\n\n${systemPrompt.trimEnd()}` : systemPrompt.trimEnd()
      m.contentParts = [{ type: 'text', text: injectedText }]
      hasInjected = true
    }
    return m
  })

  if (!hasInjected) {
    injectedMessages.unshift({
      id: `injected-system-prompt-${dayjs().valueOf()}`,
      role,
      timestamp: Date.now(),
      contentParts: [{ type: 'text', text: systemPrompt.trimEnd() }],
    })
  }

  return injectedMessages
}

/** 只把最后一段的尾部空白去掉;差异不止尾部空白时原样返回(见调用点注释)。 */
function trimLastSegmentEnd(segments: PromptSegment[], target: string): PromptSegment[] {
  const last = segments[segments.length - 1]
  if (!last) return segments
  const trimmed: PromptSegment[] = [...segments.slice(0, -1), { ...last, text: last.text.trimEnd() }]
  return joinPromptSegments(trimmed) === target ? trimmed : segments
}

/**
 * chat 模式的「记录/预览用」分段:把会话里那条 system 消息(它就是搭档提示词)接在
 * 指令段前面。
 *
 * `injectModelSystemPrompt` 拼的是 `existingText + '\n\n' + systemPrompt.trimEnd()`
 * (没有 system 消息时只有后半截),这里复刻**同一套取值**,所以
 * `joinPromptSegments(结果)` 恰好等于那条 system 消息注入后的文本 —— 预览与真实请求
 * 逐字节相同,而不是"看起来差不多"。
 */
export function withSessionSystemMessageSegments(
  messages: Message[],
  instructionSegments: PromptSegment[],
  systemPrompt: string
): PromptSegment[] {
  const trimmedPrompt = systemPrompt.trimEnd()
  const trimmedSegments =
    trimmedPrompt === systemPrompt ? instructionSegments : trimLastSegmentEnd(instructionSegments, trimmedPrompt)
  const existingSystemMessage = messages.find((message) => message.role === 'system')
  const existingText = existingSystemMessage ? getMessageText(existingSystemMessage) : ''
  if (!existingText) {
    return trimmedSegments
  }
  return [
    {
      kind: 'copilot-prompt',
      text: existingText,
      note: 'The session system message — in chat mode the Copilot prompt lives here',
    },
    // 注入器用 '\n\n' 把两者隔开,它属于后面那段的前导空白。
    ...trimmedSegments.map((segment, index) => (index === 0 ? { ...segment, text: `\n\n${segment.text}` } : segment)),
  ]
}
