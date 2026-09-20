/**
 * 窗口关闭按钮（右上角的叉号）到底做什么。
 *
 * 上游 Chatbox 关掉窗口后进程仍然活着：`main.ts` 的 `window-all-closed` 是空实现
 * （`app.quit()` 那行被注释掉了），托盘图标又一直存在，所以点叉号只是"窗口没了、
 * 应用还在托盘里"。这个定制版默认反过来 —— 点叉号就退出应用；想留托盘的人可以在
 * 设置里把开关关掉，行为回到上游那样。
 *
 * 这里刻意不 import electron / store-node，纯逻辑才能被单测锁住。
 */

/**
 * 主进程侧的兜底默认值。
 *
 * 必须与 `createDefaultSettings().quitOnClose`（packages/chatbox-core）以及
 * `settings-schema.ts` 里的 `.default(...)` 一致：主进程读的是 electron-store 里的
 * 原始 JSON，老配置里根本没有这个键，拿到的是 `undefined`，只能靠这个兜底。
 * `window-close-behavior.test.ts` 会断言这三处一致。
 */
export const DEFAULT_QUIT_ON_CLOSE = true

/** 非布尔值（老配置的 undefined、被手改坏的 config.json）一律回落到默认值。 */
export function resolveQuitOnClose(value: unknown): boolean {
  return typeof value === 'boolean' ? value : DEFAULT_QUIT_ON_CLOSE
}

/**
 * 主进程持有的当前行为。
 *
 * 第一次点叉时用的是持久化值（electron-store）；一旦渲染层推过一次
 * （设置里的开关变了就会推，见 `RendererSettingsEffects`），就以推来的即时值为准 ——
 * 设置落盘有 500ms 防抖（`StoreStorage.setItem`），只看持久化值会留下一段
 * "刚改完开关、马上点叉号却按旧行为走"的窗口期。
 */
export class WindowCloseBehavior {
  private pushed: boolean | null = null

  /** 渲染层推送的即时值（IPC `ensureQuitOnClose`）。 */
  setFromRenderer(value: unknown): void {
    this.pushed = resolveQuitOnClose(value)
  }

  /** 点叉号时是否退出整个应用。 */
  shouldQuitOnClose(persistedValue: unknown): boolean {
    return this.pushed ?? resolveQuitOnClose(persistedValue)
  }
}
