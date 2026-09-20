import { createDefaultSettings, SettingsSchema } from '@chatbox/core/domain/settings'
import { describe, expect, test } from 'vitest'
import { DEFAULT_QUIT_ON_CLOSE, resolveQuitOnClose, WindowCloseBehavior } from './window-close-behavior'

describe('quitOnClose defaults', () => {
  test('the main-process fallback agrees with the settings default', () => {
    // 主进程读的是 electron-store 里的原始 JSON：老配置里没有这个键，拿到的是 undefined，
    // 只能靠 DEFAULT_QUIT_ON_CLOSE 兜底。这两处一旦漂移，用户在设置里看到的状态
    // 与点叉号时的实际行为就会不一致，而且不会有任何报错。
    expect(createDefaultSettings().quitOnClose).toBe(DEFAULT_QUIT_ON_CLOSE)
    expect(SettingsSchema.shape.quitOnClose.parse(undefined)).toBe(DEFAULT_QUIT_ON_CLOSE)
  })

  test('the default is "close button quits the app"', () => {
    expect(DEFAULT_QUIT_ON_CLOSE).toBe(true)
  })

  test('non-boolean persisted values fall back to the default', () => {
    expect(resolveQuitOnClose(undefined)).toBe(DEFAULT_QUIT_ON_CLOSE)
    expect(resolveQuitOnClose(null)).toBe(DEFAULT_QUIT_ON_CLOSE)
    expect(resolveQuitOnClose('false')).toBe(DEFAULT_QUIT_ON_CLOSE)
    expect(resolveQuitOnClose(0)).toBe(DEFAULT_QUIT_ON_CLOSE)
    expect(resolveQuitOnClose(false)).toBe(false)
    expect(resolveQuitOnClose(true)).toBe(true)
  })
})

describe('WindowCloseBehavior', () => {
  test('uses the persisted value while the renderer has never pushed one', () => {
    const behavior = new WindowCloseBehavior()
    expect(behavior.shouldQuitOnClose(undefined)).toBe(true)
    expect(behavior.shouldQuitOnClose(false)).toBe(false)
    expect(behavior.shouldQuitOnClose(true)).toBe(true)
  })

  test('prefers the pushed value over the persisted one', () => {
    const behavior = new WindowCloseBehavior()

    // 设置落盘有 500ms 防抖（StoreStorage.setItem），所以"刚关掉开关就点叉号"时
    // 持久化值还是旧的 true —— 这一条锁住的就是那段窗口期。
    behavior.setFromRenderer(false)
    expect(behavior.shouldQuitOnClose(true)).toBe(false)

    behavior.setFromRenderer(true)
    expect(behavior.shouldQuitOnClose(false)).toBe(true)
  })

  test('garbage pushed by the renderer does not silently flip the behaviour', () => {
    const behavior = new WindowCloseBehavior()
    behavior.setFromRenderer('yes')
    expect(behavior.shouldQuitOnClose(false)).toBe(DEFAULT_QUIT_ON_CLOSE)
  })
})
