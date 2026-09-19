import { Box, Button, Group, Paper, Stack, Text, ThemeIcon } from '@mantine/core'
import { IconInfoCircle, IconSettings } from '@tabler/icons-react'
import { useTranslation } from 'react-i18next'
import type { QuotaCardAction, QuotaCardKind } from './message-error-presentation'

interface QuotaExhaustedCardProps {
  kind: QuotaCardKind
  /**
   * Retained for the analytics payload the caller sends (`upgrade-plan` /
   * `buy-expansion-pack`); there is no purchase CTA left to label with it.
   */
  action: QuotaCardAction
  onAction: () => void
  onConfigureOcr?: () => void
}

/**
 * Quota states only ever came from the hosted Chatbox AI service — every
 * `MESSAGE_ERROR_CODES.CHATBOX_AI_*_QUOTA_EXHAUSTED` code maps here. This build
 * does not include that service, so there is nothing to purchase: the card states
 * what happened and points at the local settings that can actually resolve it.
 */
export function QuotaExhaustedCard({ kind, onAction, onConfigureOcr }: QuotaExhaustedCardProps) {
  const { t } = useTranslation()
  const isOcrQuota = kind === 'ocr-quota-exhausted' || kind === 'free-ocr-quota-exhausted'

  const description = isOcrQuota
    ? t(
        'This message used the hosted Chatbox AI OCR service, which this build does not include. Choose another OCR model in settings to continue.'
      )
    : t(
        'This message came from the hosted Chatbox AI service, which this build does not include. Nothing was billed for it here.'
      )

  return (
    <Paper
      role="status"
      radius={8}
      p={16}
      withBorder
      style={{
        borderColor: 'var(--chatbox-border-primary)',
        background: 'var(--chatbox-background-primary)',
      }}
    >
      <Group align="flex-start" wrap="nowrap" gap={14}>
        <ThemeIcon
          size={38}
          radius="50%"
          variant="light"
          style={{
            flexShrink: 0,
            color: 'var(--chatbox-tint-brand)',
            background: 'var(--chatbox-background-brand-secondary)',
          }}
        >
          <IconInfoCircle size={20} stroke={1.8} />
        </ThemeIcon>

        <Box style={{ flex: 1, minWidth: 0 }}>
          <Stack gap={4}>
            <Text size="sm" fw={600} lh={1.45}>
              {isOcrQuota ? t('Chatbox AI OCR is unavailable') : t('Chatbox AI service is unavailable')}
            </Text>
            <Text size="13px" c="var(--chatbox-tint-secondary)" lh={1.6}>
              {description}
            </Text>
          </Stack>

          <Group mt={10} gap={8}>
            <Button
              h={32}
              px={14}
              radius={6}
              size="xs"
              rightSection={<IconSettings size={14} stroke={2} />}
              onClick={onAction}
              style={{
                fontWeight: 600,
                color: 'var(--chatbox-tint-white)',
                background: 'var(--chatbox-background-brand-primary)',
              }}
            >
              {t('Open Model Provider Settings')}
            </Button>
            {isOcrQuota && onConfigureOcr && (
              <Button h={32} px={14} radius={6} size="xs" variant="light" onClick={onConfigureOcr}>
                {t('OCR model settings')}
              </Button>
            )}
          </Group>
        </Box>
      </Group>
    </Paper>
  )
}
