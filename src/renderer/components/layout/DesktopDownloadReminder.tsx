import { ActionIcon, Flex, Paper, Stack, Text } from '@mantine/core'
import { IconDeviceDesktop, IconDeviceMobile, IconX } from '@tabler/icons-react'
import { useLocation } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { ScalableIcon } from '@/components/common/ScalableIcon'
import { useIsSmallScreen } from '@/hooks/useScreenChange'
import platform from '@/platform'
import { useSettingsStore } from '@/stores/settingsStore'

export default function DesktopDownloadReminder() {
  const { t } = useTranslation()
  const location = useLocation()
  const isSmallScreen = useIsSmallScreen()
  const setSettings = useSettingsStore((state) => state.setSettings)
  const dismissed = useSettingsStore((state) => state.chatboxAIDesktopPromptDismissed)

  if (platform.type !== 'web' || dismissed) {
    return null
  }

  if (location.pathname.startsWith('/settings') || Boolean((location.search as Record<string, unknown>)?.settings)) {
    return null
  }

  const mobileDescription = `${t(
    'Your chat history on web version can only be stored in the browser cache (unreliable - it may be cleaned by browser).'
  )}\n${t('Recommended to use Chatbox App')}`

  return (
    <div
      className={
        isSmallScreen
          ? 'fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-[120]'
          : 'fixed right-4 bottom-4 z-[120] w-[min(360px,calc(100vw-2rem))]'
      }
    >
      <Paper withBorder radius="lg" p="md" shadow="lg" className="backdrop-blur-sm bg-chatbox-background-primary/95">
        <Stack gap="sm">
          <Flex justify="space-between" gap="sm" align="flex-start">
            <Flex gap="sm" align="flex-start" flex={1}>
              <ScalableIcon
                icon={isSmallScreen ? IconDeviceMobile : IconDeviceDesktop}
                size={20}
                className="text-chatbox-brand mt-2 shrink-0"
              />
              {isSmallScreen ? (
                <Stack gap={2} flex={1}>
                  <Text fw={600}>{t('Recommended to use Chatbox App')}</Text>
                </Stack>
              ) : (
                <Text fw={600}>{t('More advanced features are available in Chatbox Desktop.')}</Text>
              )}
            </Flex>

            <ActionIcon
              variant="subtle"
              color="chatbox-secondary"
              onClick={() => setSettings({ chatboxAIDesktopPromptDismissed: true })}
              aria-label={t('Close') || 'Close'}
            >
              <ScalableIcon icon={IconX} size={16} />
            </ActionIcon>
          </Flex>

          {isSmallScreen ? (
            <Text size="xs" c="chatbox-secondary" style={{ whiteSpace: 'pre-line' }}>
              {mobileDescription}
            </Text>
          ) : (
            <Text size="xs" c="chatbox-secondary" style={{ whiteSpace: 'pre-line' }}>
              {t(
                '1. Your chat history on web version can only be stored in the browser cache (unreliable - it may be cleaned by browser). \n2. MCP and Knowledge Base are currently supported on the desktop app only. '
              )}
            </Text>
          )}
        </Stack>
      </Paper>
    </div>
  )
}
