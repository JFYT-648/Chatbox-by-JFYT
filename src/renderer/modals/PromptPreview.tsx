import NiceModal, { useModal } from '@ebay/nice-modal-react'
import { Badge, Button, Flex, Stack, Text } from '@mantine/core'
import { joinPromptSegments, type PromptSegment, type PromptSegmentKind } from '@shared/prompt-segments'
import { IconCheck, IconCopy } from '@tabler/icons-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { AdaptiveModal } from '@/components/common/AdaptiveModal'
import { ScalableIcon } from '@/components/common/ScalableIcon'
import { useCopied } from '@/hooks/useCopied'

/**
 * 「完整提示词」预览。
 *
 * 两处入口共用它:会话里给的是**最近一次真实发出的那一份**(`promptPreviewStore`),
 * 搭档页给的是**按当前设置预演的那一份**(带 `banner` 说明假设条件)。
 *
 * 呈现上刻意按来源分段:用户要能一眼看出"这句是谁加的"。复制按钮给的是
 * `joinPromptSegments(segments)` —— 纯字节,粘出去就是真实发出去的 system 内容,
 * 不掺任何预览专用的说明文字。
 */

/** 来源标签。key 就是英文源串,与仓库其它 i18n 一致(i18next-parser 只扫字面量)。 */
const SEGMENT_LABELS: Record<PromptSegmentKind, string> = {
  'copilot-prompt': 'Copilot prompt',
  'agent-identity': 'Agent identity',
  soul: 'Soul',
  memories: 'Memories',
  'tool-instructions': 'Tool instructions',
  'runtime-metadata': 'Runtime metadata',
  'time-reminder': 'Time reminder',
}

/** 短到一定程度就不必占一整块(如 Soul 段的 `</soul>` 收尾)。 */
const INLINE_SEGMENT_MAX_CHARS = 24

export interface PromptPreviewProps {
  segments: PromptSegment[]
  /** 挂在用户消息尾部的时间提醒。**不在 system 内容里**,所以单独一块显示。 */
  timeReminderSegments?: PromptSegment[]
  /** 顶部横幅:说明这份预览是"实际发出的"还是"预演的",以及预演的假设条件。 */
  banner?: string
  /** 元信息行(已本地化)。 */
  facts?: Array<{ label: string; value: string }>
  /** 底部补充说明。 */
  footnote?: string
  /**
   * 是否提供"复制"。默认 true(会话里的那一份是真实字节)。
   * 预演模式传 false —— 那里含占位文本,复制出去会冒充真实提示词。
   */
  copyable?: boolean
}

const PromptPreview = NiceModal.create(
  ({ segments, timeReminderSegments = [], banner, facts, footnote, copyable = true }: PromptPreviewProps) => {
    const modal = useModal()
    const { t } = useTranslation()
    // 只把 system 段拼进复制内容:时间提醒本来就不在 system 里,混进去就不是真实字节了。
    const systemText = useMemo(() => joinPromptSegments(segments), [segments])
    const { copied, copy } = useCopied(systemText)

    const onClose = () => {
      modal.resolve()
      modal.hide()
    }

    const renderSegment = (segment: PromptSegment, key: string) => {
      const body = segment.text.trim()
      const label = t(SEGMENT_LABELS[segment.kind])
      return (
        <Stack key={key} gap="xxs">
          <Flex align="center" justify="space-between" gap="xs">
            <Flex align="center" gap="xs">
              <Badge size="sm" variant="light" radius="sm">
                {label}
              </Badge>
              {segment.note ? (
                <Text size="xs" c="chatbox-tertiary">
                  {t(segment.note)}
                </Text>
              ) : null}
            </Flex>
            <Text size="xs" c="chatbox-tertiary">
              {body.length}
            </Text>
          </Flex>
          {body.length <= INLINE_SEGMENT_MAX_CHARS ? (
            <Text size="xs" c="chatbox-secondary" ff="monospace">
              {body}
            </Text>
          ) : (
            <div className="bg-chatbox-background-secondary border border-solid border-chatbox-border-secondary rounded-lg max-h-[45vh] overflow-y-auto p-sm">
              <Text
                component="pre"
                style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontFamily: 'monospace', fontSize: '0.9rem' }}
              >
                {body}
              </Text>
            </div>
          )}
        </Stack>
      )
    }

    return (
      <AdaptiveModal opened={modal.visible} onClose={onClose} size="xl" centered title={t('Full prompt')}>
        <Stack gap="md">
          {banner ? (
            <div className="bg-chatbox-background-secondary border border-solid border-chatbox-border-secondary rounded-lg p-sm">
              <Text size="xs" c="chatbox-secondary">
                {banner}
              </Text>
            </div>
          ) : null}

          {facts && facts.length > 0 ? (
            <Flex gap="lg" wrap="wrap">
              {facts.map((fact) => (
                <Stack key={fact.label} gap={0}>
                  <Text size="xs" c="chatbox-tertiary">
                    {fact.label}
                  </Text>
                  <Text size="sm">{fact.value}</Text>
                </Stack>
              ))}
            </Flex>
          ) : null}

          <Stack gap="md">{segments.map((segment, index) => renderSegment(segment, `segment-${index}`))}</Stack>

          {timeReminderSegments.length > 0 ? (
            <Stack gap="xs">
              <Text size="sm" fw={500}>
                {t('Injected outside the system content')}
              </Text>
              <Text size="xs" c="chatbox-tertiary">
                {t(
                  'These are merged into the tail of the user turn they belong to, so they are not part of the system bytes copied above.'
                )}
              </Text>
              {timeReminderSegments.map((segment, index) => renderSegment(segment, `reminder-${index}`))}
            </Stack>
          ) : null}

          {footnote ? (
            <Text size="xs" c="chatbox-tertiary">
              {footnote}
            </Text>
          ) : null}
        </Stack>

        <AdaptiveModal.Actions>
          <AdaptiveModal.CloseButton onClick={onClose} />
          {copyable ? (
            <Button
              onClick={copy}
              variant="light"
              leftSection={<ScalableIcon size={16} icon={copied ? IconCheck : IconCopy} />}
            >
              {copied ? t('copied to clipboard') : t('copy')}
            </Button>
          ) : null}
        </AdaptiveModal.Actions>
      </AdaptiveModal>
    )
  }
)

export default PromptPreview
