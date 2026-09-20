// 这个库解决了移动端异形屏的显示安全区域的问题，比如iPhoneX，iPhone11等
// 这个库引入后，将设置全局的css变量 --mobile-safe-area-inset-top, --mobile-safe-area-inset-bottom, --mobile-safe-area-inset-left, --mobile-safe-area-inset-right
// 通过这些变量，可以在css中设置安全区域的padding，margin等，来规避异形屏的显示问题
// 为了达到最好的效果，在 html 的 meta 标签中设置 viewport-fit=cover
//
// 由 index.tsx 在 CHATBOX_BUILD_TARGET === 'mobile_app' 时加载。两个移动端平台都要加载：
// 这个文件里没有任何 iOS 专属逻辑，而安卓同样需要这些变量。
//
// 历史 bug（本次修掉）：这个模块曾经只在 CHATBOX_BUILD_PLATFORM === 'ios' 时被 import，
// 而那是编译期常量，于是安卓构建里条件恒为 false、整个模块连 chunk 都不生成。结果是四个
// CSS 变量始终为空（release 包实测都取不到值），所有读它们的 padding 退化成 0：
// 顶部导航栏被状态栏压住、底部免责声明贴着手势条、底部弹窗的安全区间距消失。

import { SafeArea } from 'capacitor-plugin-safe-area'
import type { SafeAreaInsets } from 'capacitor-plugin-safe-area'
import { Keyboard } from '@capacitor/keyboard'

/** CSS 变量名与插件字段名一一对应。 */
const INSET_KEYS = ['top', 'right', 'bottom', 'left'] as const

/**
 * 键盘是否正处于弹出状态。
 *
 * 用途：键盘弹起时底部 inset 必须按 0 处理（Android 的 adjustResize 已经把视口压到键盘
 * 之上，此时视口底部之上没有任何系统栏）。但 safeAreaChanged 可能在之后触发并把这个值写
 * 回来，所以需要这个状态让 safeAreaChanged 尊重"键盘期间底部为 0"。
 */
let keyboardVisible = false

/** 把一份 insets 写进 CSS 变量。键盘期间的 bottom 一律为 0。 */
function applyInsets(insets: SafeAreaInsets['insets'] | undefined | null): void {
  if (!insets) return
  for (const key of INSET_KEYS) {
    const raw = insets[key]
    if (typeof raw !== 'number') continue
    const value = key === 'bottom' && keyboardVisible ? 0 : raw
    document.documentElement.style.setProperty(`--mobile-safe-area-inset-${key}`, `${value}px`)
  }
}

/**
 * 读取当前 insets 并写入。
 *
 * 失败时打日志而不是静默吞掉：静默失败正是这个模块曾经埋了 bug 却没人发现的原因。
 */
async function refreshInsets(): Promise<void> {
  try {
    const { insets } = await SafeArea.getSafeAreaInsets()
    applyInsets(insets)
  } catch (error) {
    console.error('Failed to read safe area insets:', error)
  }
}

/**
 * 键盘生命周期。
 *
 * 两端事件名不同：Android 发 keyboardDidShow / keyboardDidHide，iOS 发
 * keyboardWillShow / keyboardWillHide（Capacitor 文档也说明 Android 上 will 与 did 几乎
 * 同时触发）。所以四个都监听；处理函数幂等，重复触发无副作用。
 */
function onKeyboardShown(): void {
  keyboardVisible = true
  document.documentElement.style.setProperty('--mobile-safe-area-inset-bottom', '0px')
}

function onKeyboardHidden(): void {
  keyboardVisible = false
  // 重新读取真值而不是复用首次快照：导航栏模式可能在键盘期间改变。
  void refreshInsets()
}

void (async () => {
  await refreshInsets()

  try {
    // Android 12+ 上横竖屏切换、进入/退出分屏、导航栏模式改变都会重发该事件，
    // 所以重新读取真值即可，不必依赖首帧快照。
    await SafeArea.addListener('safeAreaChanged', (data: SafeAreaInsets) => {
      applyInsets(data?.insets)
    })
  } catch (error) {
    console.error('Failed to subscribe to safeAreaChanged:', error)
  }

  // 四个事件名逐个注册，不能循环传联合类型：Keyboard 的 addListener 是每个事件名一个
  // 重载，传 union 会匹配不上任何一个重载（TS2769）。
  try {
    Keyboard.addListener('keyboardWillShow', onKeyboardShown)
  } catch (error) {
    console.error('Failed to subscribe to keyboardWillShow:', error)
  }
  try {
    Keyboard.addListener('keyboardDidShow', onKeyboardShown)
  } catch (error) {
    console.error('Failed to subscribe to keyboardDidShow:', error)
  }
  try {
    Keyboard.addListener('keyboardWillHide', onKeyboardHidden)
  } catch (error) {
    console.error('Failed to subscribe to keyboardWillHide:', error)
  }
  try {
    Keyboard.addListener('keyboardDidHide', onKeyboardHidden)
  } catch (error) {
    console.error('Failed to subscribe to keyboardDidHide:', error)
  }
})()
