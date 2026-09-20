import { App } from '@capacitor/app'

/**
 * Android 返回键(含返回手势)的统一处理。
 *
 * 背景:Capacitor 的 App 插件在**没有** JS 监听时,会由原生直接弹 WebView 的 history
 * (`AppPlugin.handleOnBackPressed`:`if (!hasListeners(EVENT_BACK_BUTTON)) { if (webView.canGoBack()) webView.goBack(); }`)。
 * 一旦注册了监听,原生就**不再自动弹 history**,改由 JS 决定。
 *
 * 原来的问题是没人注册监听:弹窗(搭档设置等)是 React 状态,不在路由栈里,所以手势返回
 * 直接弹出路由历史 —— 上一级菜单被关掉、弹窗还开着。
 *
 * 所以这里只注册**一个**全局监听,并自己复刻原生的 history 行为,优先级是:
 *   1. 有弹窗打开 → 关掉最上层弹窗(返回键不穿透到路由)
 *   2. 否则 → `window.history.back()`,与注册监听之前的行为一致
 *   3. 已经在根路由 → 退出应用(先压一个哨兵条目,避免退出动画期间路由跳动)
 *
 * 只用一个监听是有意为之:`backButton` 没有优先级参数,多个监听会**全部**触发,
 * 若每个弹窗各自注册,一次返回会连锁关掉所有弹窗。
 */

/** 拦截器返回 true 表示"这次返回我处理了",不再向下走。 */
type BackInterceptor = () => boolean

const interceptors: BackInterceptor[] = []

/**
 * 注册一个返回拦截器(后进先出)。
 *
 * @returns 注销函数。组件卸载时务必调用,否则会留下永远为 true 的拦截器,把返回键吃掉。
 */
export function registerBackInterceptor(interceptor: BackInterceptor): () => void {
  interceptors.push(interceptor)
  return () => {
    const index = interceptors.lastIndexOf(interceptor)
    if (index !== -1) interceptors.splice(index, 1)
  }
}

/** 当前是否有拦截器(供测试与诊断使用)。 */
export function hasBackInterceptor(): boolean {
  return interceptors.length > 0
}

/** 压入一个哨兵 history 条目,使退出前的短暂窗口内路由不会跳动。 */
function pushSentinelEntry(): void {
  try {
    window.history.pushState({ __chatboxBackSentinel: true }, '')
  } catch {
    // 压栈失败不影响退出本身。
  }
}

let installed = false

/**
 * 处理一次返回键。原生回调与调试钩子共用同一条路径,保证验证走的是真实代码。
 */
function handleBackPress(canGoBack: boolean): void {
  // 1) 先给最上层弹窗一次机会。
  const top = interceptors[interceptors.length - 1]
  if (top) {
    if (top()) return
    // 拦截器拒绝处理(例如已经在弹窗内部的上一级视图),继续按下面的规则走。
  }

  // 2) 与注册监听前的原生行为保持一致:能后退就后退。
  if (canGoBack) {
    window.history.back()
    return
  }

  // 3) 已在根路由 —— 退出应用,等同于注册监听前的默认行为。
  //    先压哨兵,避免退出过程中路由发生可见跳变。
  pushSentinelEntry()
  void App.exitApp().catch((error) => console.warn('Failed to exit app on back button:', error))
}

/**
 * 安装全局返回键处理。重复调用无副作用。
 *
 * @returns 卸载函数(主要给测试用;应用生命周期内不需要卸载)
 */
export function installAndroidBackButtonHandler(): () => void {
  if (installed) return () => undefined
  installed = true

  let cancelled = false
  let remove: (() => void) | undefined

  App.addListener('backButton', ({ canGoBack }: { canGoBack: boolean }) => {
    handleBackPress(canGoBack)
  })
    .then((handle) => {
      if (cancelled) {
        void handle.remove()
        return
      }
      remove = () => {
        void handle.remove()
      }
    })
    .catch((error) => {
      installed = false
      console.warn('Failed to register Android back button handler:', error)
    })

  return () => {
    cancelled = true
    remove?.()
    installed = false
  }
}
