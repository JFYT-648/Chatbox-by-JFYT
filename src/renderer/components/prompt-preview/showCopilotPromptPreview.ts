import NiceModal from '@ebay/nice-modal-react'
import type { PromptSegment } from '@shared/prompt-segments'
import type { CopilotDetail } from '@shared/types'
import { t } from 'i18next'
import { buildModelSystemPromptSegments } from '@/packages/model-calls/message-utils'
import { settingsService } from '@/settings-runtime'
import { listMemoriesForScope } from '@/stores/agentPersonaStore'
import { getCopilotMemorySelection } from '@/stores/copilotStore'

/**
 * 「我的搭档」侧的完整提示词**预演**。
 *
 * 这里没有会话上下文 —— 没有模型实例、没有会话冻结的快照、没有那一轮真实构建出来的工具集
 * —— 所以它**不可能**与真实请求逐字节一致,弹窗用 `banner`/`footnote` 把假设条件写明,
 * 并且**不提供复制**(见 `PromptPreview` 的 `copyable`)。真要看"实际发出去的那一份",
 * 去会话里点同一个入口,那份是记录下来的真实字节。
 *
 * 为什么按 chat 模式预演:`agentMode` 是**会话级**字段(`SessionSettings`),全局设置里没有它
 * —— 新会话默认未设置,`computeEffectiveAgentMode` 把它算作 `off`。也就是说 chat 模式就是
 * 搭档在新会话里的实际形态。会话里手动开了 agent 模式的话,这段提示词会改走 Soul overlay,
 * 那种情况只能看会话里的真实记录。
 *
 * 复用的是**同一批纯函数**(`buildModelSystemPromptSegments`),不是另写一份拼装逻辑 ——
 * 否则两边的格式迟早分叉,而分叉不会有任何报错。
 */
export async function showCopilotPromptPreview(copilot: CopilotDetail): Promise<void> {
  const settings = settingsService.getSettings()
  const modelId = settings.defaultChatModel?.model || t('None') || ''
  const now = Date.now()

  const memorySelection = await getCopilotMemorySelection(copilot.id)
  const memories = await listMemoriesForScope(memorySelection.scope)

  // 工具指令取决于会话:工作目录、已加载技能、MCP 服务器、代码执行开关……这里只能放一条
  // 占位说明。它是**唯一**一处不是真实内容的段,note 里标明,弹窗也不给复制。
  const placeholderInstructions = t(
    'Tool instructions depend on the session (working directories, skills, MCP), so they are not part of this preview.'
  )

  const segments: PromptSegment[] = [
    {
      kind: 'copilot-prompt',
      text: copilot.prompt,
      note: 'The session system message — in chat mode the Copilot prompt lives here',
    },
    ...buildModelSystemPromptSegments(modelId, placeholderInstructions, {
      conversationStartedAt: now,
      includeDefaultMetadata: true,
    }).map((segment) =>
      segment.kind === 'tool-instructions'
        ? { ...segment, note: 'Placeholder: the real block is built per session' }
        : segment
    ),
  ]

  void NiceModal.show('prompt-preview', {
    segments,
    copyable: false,
    banner: `${t('Assuming chat mode, because agent mode is off in your current settings.')} ${t('Preview only: assembled from your current settings, not from a request that was actually sent.')}`,
    facts: [
      { label: t('Model'), value: modelId },
      { label: t('Memories'), value: String(memories.length) },
    ],
    footnote: `${t('In a conversation with agent mode on, this prompt is injected as a Soul overlay instead.')} ${t('Open the same preview from a conversation to see and copy the bytes that were actually sent.')}`,
  })
}
