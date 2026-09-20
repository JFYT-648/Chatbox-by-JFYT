// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The Capacitor App plugin is mocked so the handler installed by
 * installAndroidBackButtonHandler can be driven directly, the same way
 * AgentModeButton.test.tsx stubs it.
 */
const { addListenerMock, exitAppMock, captured } = vi.hoisted(() => {
  const captured: { handler?: (event: { canGoBack: boolean }) => void } = {}
  return {
    captured,
    addListenerMock: vi.fn(async (event: string, handler: (e: { canGoBack: boolean }) => void) => {
      if (event === 'backButton') captured.handler = handler
      return { remove: vi.fn(async () => undefined) }
    }),
    exitAppMock: vi.fn(async () => undefined),
  }
})

vi.mock('@capacitor/app', () => ({
  App: {
    addListener: addListenerMock,
    exitApp: exitAppMock,
  },
}))

type Module = typeof import('./android_back_button')

async function loadModule(): Promise<Module> {
  vi.resetModules()
  captured.handler = undefined
  addListenerMock.mockClear()
  exitAppMock.mockClear()
  return import('./android_back_button')
}

/** Press the hardware back button / perform the back gesture. */
function pressBack(canGoBack: boolean) {
  if (!captured.handler) throw new Error('back handler was not installed')
  captured.handler({ canGoBack })
}

describe('android back button', () => {
  beforeEach(() => {
    // Keep the jsdom history deterministic between cases.
    window.history.replaceState({}, '', '/')
  })

  it('closes the top-most interceptor instead of navigating back', async () => {
    const mod = await loadModule()
    mod.installAndroidBackButtonHandler()

    const close = vi.fn(() => true)
    mod.registerBackInterceptor(close)

    const backSpy = vi.spyOn(window.history, 'back')
    pressBack(true)

    expect(close).toHaveBeenCalledTimes(1)
    // The whole point of the fix: the back gesture must not also pop the route.
    expect(backSpy).not.toHaveBeenCalled()
    expect(exitAppMock).not.toHaveBeenCalled()
    backSpy.mockRestore()
  })

  it('falls through to history back when an interceptor declines', async () => {
    const mod = await loadModule()
    mod.installAndroidBackButtonHandler()

    const declines = vi.fn(() => false)
    mod.registerBackInterceptor(declines)

    const backSpy = vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
    pressBack(true)

    expect(declines).toHaveBeenCalledTimes(1)
    expect(backSpy).toHaveBeenCalledTimes(1)
    backSpy.mockRestore()
  })

  it('falls back to history back when nothing is registered', async () => {
    const mod = await loadModule()
    mod.installAndroidBackButtonHandler()

    const backSpy = vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
    pressBack(true)

    expect(backSpy).toHaveBeenCalledTimes(1)
    expect(exitAppMock).not.toHaveBeenCalled()
    backSpy.mockRestore()
  })

  it('exits the app at the root route instead of doing nothing', async () => {
    const mod = await loadModule()
    mod.installAndroidBackButtonHandler()

    const backSpy = vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
    pressBack(false)

    expect(backSpy).not.toHaveBeenCalled()
    expect(exitAppMock).toHaveBeenCalledTimes(1)
    backSpy.mockRestore()
  })

  it('only lets the top-most interceptor handle the press', async () => {
    const mod = await loadModule()
    mod.installAndroidBackButtonHandler()

    const lower = vi.fn(() => true)
    const upper = vi.fn(() => true)
    mod.registerBackInterceptor(lower)
    mod.registerBackInterceptor(upper)

    pressBack(true)

    expect(upper).toHaveBeenCalledTimes(1)
    // A single press must not cascade through the whole stack.
    expect(lower).not.toHaveBeenCalled()
  })

  it('stops intercepting once the returned disposer is called', async () => {
    const mod = await loadModule()
    mod.installAndroidBackButtonHandler()

    const close = vi.fn(() => true)
    const dispose = mod.registerBackInterceptor(close)
    expect(mod.hasBackInterceptor()).toBe(true)

    dispose()
    expect(mod.hasBackInterceptor()).toBe(false)

    const backSpy = vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
    pressBack(true)

    expect(close).not.toHaveBeenCalled()
    expect(backSpy).toHaveBeenCalledTimes(1)
    backSpy.mockRestore()
  })

  it('does not stack duplicate native listeners when installed twice', async () => {
    const mod = await loadModule()
    mod.installAndroidBackButtonHandler()
    mod.installAndroidBackButtonHandler()

    expect(addListenerMock.mock.calls.filter(([event]) => event === 'backButton')).toHaveLength(1)
  })
})
