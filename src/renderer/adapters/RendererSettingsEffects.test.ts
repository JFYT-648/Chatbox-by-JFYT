import { SettingsService } from '@chatbox/core/application/settings'
import type { SettingsStoragePort } from '@chatbox/core/ports'
import { describe, expect, test, vi } from 'vitest'
import { RendererSettingsEffects, type RendererSettingsEffectsHost } from './RendererSettingsEffects'

const memoryStorage: SettingsStoragePort = {
  read: async () => null,
  write: async () => undefined,
  remove: async () => undefined,
}

describe('RendererSettingsEffects', () => {
  test('projects only host-owned shortcut, proxy and auto-launch changes', () => {
    const service = new SettingsService(memoryStorage, { isDesktopLike: true })
    const host: RendererSettingsEffectsHost = {
      ensureShortcutConfig: vi.fn(),
      ensureProxyConfig: vi.fn(),
      ensureAutoLaunch: vi.fn(),
      ensureQuitOnClose: vi.fn(),
    }
    const effects = new RendererSettingsEffects(service, host)
    effects.start()
    effects.start()

    service.updateSettings({ language: 'ja' })
    expect(host.ensureShortcutConfig).not.toHaveBeenCalled()
    expect(host.ensureProxyConfig).not.toHaveBeenCalled()
    expect(host.ensureAutoLaunch).not.toHaveBeenCalled()
    expect(host.ensureQuitOnClose).not.toHaveBeenCalled()

    service.updateSettings((settings) => ({
      shortcuts: { ...settings.shortcuts, newChat: 'mod+shift+c' },
      proxy: 'http://127.0.0.1:7890',
      autoLaunch: true,
    }))
    expect(host.ensureShortcutConfig).toHaveBeenCalledOnce()
    expect(host.ensureProxyConfig).toHaveBeenCalledWith({ proxy: 'http://127.0.0.1:7890' })
    expect(host.ensureAutoLaunch).toHaveBeenCalledWith(true)
    expect(host.ensureQuitOnClose).not.toHaveBeenCalled()

    effects.stop()
    service.updateSettings({ autoLaunch: false })
    expect(host.ensureAutoLaunch).toHaveBeenCalledOnce()
  })

  test('pushes the close-button behaviour to the host on every change', () => {
    const service = new SettingsService(memoryStorage, { isDesktopLike: true })
    const host: RendererSettingsEffectsHost = {
      ensureShortcutConfig: vi.fn(),
      ensureProxyConfig: vi.fn(),
      ensureAutoLaunch: vi.fn(),
      ensureQuitOnClose: vi.fn(),
    }
    const effects = new RendererSettingsEffects(service, host)
    effects.start()

    // 默认是"点叉号退出应用"，但启动时不推 —— 主进程自己会读持久化值。
    expect(host.ensureQuitOnClose).not.toHaveBeenCalled()

    service.updateSettings({ quitOnClose: false })
    expect(host.ensureQuitOnClose).toHaveBeenCalledOnce()
    expect(host.ensureQuitOnClose).toHaveBeenCalledWith(false)

    service.updateSettings({ quitOnClose: true })
    expect(host.ensureQuitOnClose).toHaveBeenCalledTimes(2)
    expect(host.ensureQuitOnClose).toHaveBeenLastCalledWith(true)

    // 值没变就不推，免得每次改别的设置都往主进程发一次。
    service.updateSettings({ quitOnClose: true })
    expect(host.ensureQuitOnClose).toHaveBeenCalledTimes(2)

    effects.stop()
  })
})
