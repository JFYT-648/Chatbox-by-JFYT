import NiceModal from '@ebay/nice-modal-react'
import { t } from 'i18next'
import { usePromptPreviewStore } from '@/stores/promptPreviewStore'

/**
 * 打开会话的「完整提示词」预览。
 *
 * 数据来源是**最近一次真实生成时记下的那一份**(见 `promptPreviewStore` 的说明),
 * 所以展示与复制的都是实际发出去的字节,不是重新拼出来的近似值。
 */
export function showSessionPromptPreview(sessionId: string | undefined): void {
  const snapshot = sessionId ? usePromptPreviewStore.getState().bySessionId[sessionId] : undefined
  if (!snapshot) {
    void NiceModal.show('prompt-preview', {
      segments: [],
      banner: t('No prompt recorded for this conversation yet. Send one message first.'),
    })
    return
  }
  void NiceModal.show('prompt-preview', {
    segments: snapshot.segments,
    timeReminderSegments: snapshot.timeReminderSegments,
    facts: [
      { label: t('Model'), value: snapshot.modelId },
      { label: t('Agent mode'), value: snapshot.agentMode === 'on' ? t('On') : t('Off') },
      { label: t('Tools'), value: String(snapshot.toolNames.length) },
      { label: t('Recorded'), value: new Date(snapshot.recordedAt).toLocaleTimeString() },
    ],
    footnote: t(
      'This is the most recent request actually sent in this conversation (only kept in memory for this run).'
    ),
  })
}
