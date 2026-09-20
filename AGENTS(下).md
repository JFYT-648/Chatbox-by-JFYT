# 定制版 Chatbox —— Agent / 开发者须知(下):陷阱 · 验证 · 产物

> 这是 [`AGENTS.md`](AGENTS.md) 的**下篇**。上篇(定位与环境、两端改了什么、陷阱索引、协作约定)永远能一次读完;
> 这一篇装的是**动手时才需要查的东西**,按需翻。

**本篇目录**

| 章 | 内容 | 什么时候读 |
|---|---|---|
| 1 | **已知陷阱 26 条**(编号 `P.1` – `P.26`) | 动手前扫一遍;出怪事时按症状搜 |
| 2 | 验证方法与工具(脚本清单 + 复现步骤) | 要出证据、要验收的时候 |
| 3 | 产物明细(SHA256、签名指纹、已实测通过的清单) | 交付、核对哈希时 |
| 4 | 待办 | 接手时看还剩什么 |

> ⚠️ 陷阱编号 `P.n` 与历史版本 `6.n` 的对应关系只对 `P.1` – `P.24` 成立(那 24 条原先放在上篇第 6 章)。旧笔记里出现「见 6.13」一律等价于「见 P.13」;`P.25` / `P.26` 是后加的,没有历史编号。
> ⚠️ `P.22` – `P.24` 是安卓修复那轮新加的,讲的是三条**"页面上看起来完全正常、只是某处静默失效"**的缺陷,建议先读这三条。

---

## 1. 已知陷阱(26 条)

### P.1 有 11 个测试失败 —— 那是**基线**,别去修

本机(Windows,缺 ripgrep)在**未改动的上游 commit** 上就有 11 项失败(分布在 8 个文件里):

```
src/main/copy-ripgrep.test.ts
src/main/skills/__tests__/discovery.test.ts
src/main/skills/user-exec-runner.test.ts
src/main/sandbox/persist-artifact.test.ts
src/main/command-output-capture.test.ts
src/main/session-attachment-rag/db.test.ts
src/main/session-attachment-rag/file-loaders.test.ts
src/renderer/stores/session/attachment-ownership.test.ts
```

**判断自己是否引入回归的正确方法**:把失败集合与 `.tools/evidence/baseline-test-failures.log` 对比(用 `Compare-Object` 看**两个方向**是否都为空)。基线用 `git stash` 在 `0cf406cb` 上复跑得到,已逐条确认一致。

当前全量结果(`.tools/evidence/full-suite-final.log`,2026-09-20):`Test Files 8 failed | 433 passed | 2 skipped`、`Tests 11 failed | 4478 passed | 71 skipped`,失败集合与基线**逐条一致**。

### P.2 `custom_win_sign.js` / `release-win.sh` 上游 main 分支缺失

`electron-builder.yml` 引用 `./custom_win_sign.js`,但该文件只存在于**悬空提交** `1629a9fc`(不属于任何分支)。`resolveFunction()` 在模块缺失时会**抛错终止构建**。

已从该提交恢复。缺失的还有 `release-win.sh`(`pnpm release:win` 用)和 `.erb/scripts/delete-source-maps-runner.js`(`pnpm build:web` 与 `pnpm mobile:sync:android` 都会调它,已从悬空提交 `f0ab83a7` 恢复)—— 前者不影响 Windows 打包。

### P.3 显示器 150% 缩放 → 应用渲染成窄屏布局

本机 `devicePixelRatio = 1.5`,窗口 1027 物理像素只等于 471 CSS 像素,低于 MUI 的 `sm` 断点,应用会走**移动端布局**(设置侧栏不显示)。

用 CDP 强制桌面视口来观察真实布局:

```powershell
& "$node22\node.exe" .tools\tooling\cdp-eval.mjs --file .tools\tooling\cdp-expressions\probe-desktop.js --viewport 1400x900
```

### P.4 Electron 窗口可能启动即隐藏

`IsWindowVisible` / `WS_VISIBLE` 为 false 时窗口不可见(启动期竞争导致)。用 `.tools/tooling/list-windows.ps1` 检查。

### P.5 三个 userData 目录,别搞混

| 场景 | 目录 | 来源 |
|---|---|---|
| dev | `%APPDATA%\xyz.chatboxapp.ce` | 根 `package.json` 的 `productName` |
| 打包版 | `%APPDATA%\jfyt.chatbox.app` | `release/app/package.json` 的 `productName` |
| 官方版 | `%APPDATA%\xyz.chatboxapp.app` | **用户真实数据,禁止访问** |

安卓端的数据在设备上:`/data/data/jfyt.chatbox.app/`(SQLite 在 `databases/`,应用日志在 `files/chatbox-app.log`)—— 与官方 APK 的目录天然隔离。

### P.6 已修掉的死代码,别改回去

`model.injectDefaultMetadata`(声明在 `src/shared/models/abstract-ai-sdk.ts`,由 provider 定义从 `globalSettings` 赋值)**至今没有任何地方读取**。真正的门控在 `agent-harness.ts` 用 `globalSettings.injectDefaultMetadata` 直接判断。在 provider 层"补上读取"是错误做法。

### P.7 `useChatboxAIModels` 曾是无条件联网点

它**不登录也会**在挂载时请求 chatboxai.app 拉模型清单。现已 `enabled: false` 并返回空目录。改动它时注意保持这个性质。

### P.8 安装目录由**两部分**决定,只看 `productName` 会判断错

`getWindowsInstallationDirName()` 只决定叶目录的**名字**,**父目录**由安装模式决定:

```nsis
; multiUser.nsh
StrCpy $INSTDIR "$0\${APP_FILENAME}"     ; $0 = $PROGRAMFILES64  → per-machine
StrCpy $0 "$LocalAppData\Programs"       ; → per-user
```

`NsisTarget.js:435-443` 的映射:

| `nsis.perMachine` | 定义的宏 | 结果 |
|---|---|---|
| `true` | `INSTALL_MODE_PER_ALL_USERS` | 无选择页,固定 `C:\Program Files\<name>`,UAC 提权 |
| 未设(false) | `INSTALL_MODE_PER_ALL_USERS_REQUIRED`(因为 `!oneClick`) | **显示**"所有用户/仅为我"选择页,**默认选中「仅为我」** → `%LOCALAPPDATA%\Programs\<name>` |

本项目设为 `perMachine: true`,所以是 `C:\Program Files\Chatbox_by_JFYT`。
改这里之前请先跑 `verify-identity.cjs` 确认(`install mode` 一行会直接说明)。

### P.9 locale JSON 改写的安全做法

14 个语言文件按英文源串为 key。手动追加 key 前**先做字节级 round-trip 校验**(`json.dumps(data, indent=2, ensure_ascii=False) + "\n"` 必须能完整复现原文件),否则会重排 1400+ 条无关条目。只需补 `en` / `zh-Hans` / `zh-Hant`,其余回退到 `en`(`fallbackLng: 'en'`)。

### P.10 URL 协议不由安装器注册 —— 卸载必须手动清

`app.setAsDefaultProtocolClient()` 是在**应用运行时**写 `HKCU\Software\Classes\<scheme>` 的,NSIS 安装器完全不知道这件事。所以卸载器默认**不会**清理该键,结果留下一个**指向已删除 exe 的死协议处理器**,之后点 `<scheme>://` 链接必然失败。

`assets/installer.nsh` 里已用 `customUnInstall` 宏处理:

```nsis
!macro customUnInstall
  DeleteRegKey HKCU "Software\Classes\jfyt-chatbox"
  DeleteRegKey HKLM "Software\Classes\jfyt-chatbox"
!macroend
```

改协议名时**必须同时改这里**;`verify-identity.cjs` 的最后一项检查会交叉校验 `deep-link.ts` 与 `installer.nsh` 是否一致。

另外要注意:`setAsDefaultProtocolClient` 只写 HKCU(即使进程已提权),所以 `HKLM` 那行通常是空操作,保留是为了应对将来以其他方式注册的情况。

### P.11 非 special scheme 的 URL 解析**随 WebView 版本漂移** —— 所以手写 `parseDeepLinkTarget()`

`mobile_platform.ts` 原先用 `new URL(link).hostname === 'provider'` 判断深链目标。对**非 special scheme**(URL 标准不认识的自定义 scheme,包括我们的 `jfyt-chatbox`),解析器**不把 `://` 之后当成 authority**。同一份输入在不同运行时上结果不同:

| 环境 | `new URL('jfyt-chatbox://provider/import?config=x')` |
|---|---|
| 模拟器 · WebView **124**.0.6367.219 | `hostname=""` `pathname="//provider/import"` → 匹配**失败** |
| 真机 · WebView **131**.0.6778.260 | `hostname="provider"` `pathname="/import"` → 与 Node 一致 |
| Node 22 | `hostname="provider"` `pathname="/import"` |

所以根因不是"安卓上必然失败",而是**在部分 WebView 版本上失败**。Android WebView 是**独立于固件更新**的组件,124 这个量级的版本仍在大量使用;而只在新设备上验证会漏掉它。修法是手写拆分(`src/shared/deep-link.ts` 的 `parseDeepLinkTarget()`),让行为跨版本一致,契约用 Node 上的单元测试锁住。

**教训(值得记住)**:一个只在旧运行时复现的缺陷,只用一台新设备验证会漏掉,只用旧模拟器验证又会误判影响面 —— **两边都测**才得出准确结论。

### P.12 Capacitor 7 的插件自动发现**只覆盖 npm 安装的插件**

Capacitor 7 从生成资产 `capacitor.plugins.json` 里发现插件(`PluginManager` 在 `BridgeActivity.onCreate` 里加载该文件,再反射每个 `classpath`)。**那个文件只列 npm 安装的插件** —— 所以**本应用内自写的插件永远不会被自动发现,必须手动 `registerPlugin`**。

`MainActivity.java` 就是为此存在的:

```java
@Override
public void onCreate(Bundle savedInstanceState) {
    registerPlugin(DocumentSaverPlugin.class);   // 必须在 super.onCreate 之前
    super.onCreate(savedInstanceState);
}
```

`registerPlugin` 只是往 `bridgeBuilder` 追加,而那个 builder 是 `BridgeActivity` 的字段初始化器(先于本方法执行),所以放在 `super.onCreate` 之前是安全的,也是 Capacitor 官方给本地插件的写法。

### P.13 MIUI 禁止 `adb shell input` 与 `settings put` —— 自动化点击/唤醒在这台设备上不可行

在这台真机(Redmi 24069RA21C / Android 15 / MIUI)上**实测**(2026-09-20,设备 `248311d1`):

| 命令 | 结果 |
|---|---|
| `adb shell input tap 5 5` | `SecurityException: Injecting input events requires the caller … to have the INJECT_EVENTS permission`(exit 255) |
| `adb shell input keyevent 26` | 同一条 `INJECT_EVENTS` 异常(exit 255);**实测它并没有把息屏的设备唤醒**(`mWakefulness` 仍为 `Dozing`) |
| `adb shell settings put system screen_off_timeout 60000` | `SecurityException: com.android.shell was not granted this permission: android.permission.WRITE_SETTINGS`(exit 255) |
| `adb shell settings get system screen_off_timeout` | 正常(exit 0)—— **读**没被禁,只有**写**被禁 |

根因:MIUI 收紧了 shell 用户的这两项授权(原生 Android 的 `shell` 用户通常持有 `INJECT_EVENTS`,并有 `settings put` 的 appop 例外)。

**后果(实际操作上最重要的一点)**:`android-acceptance.ps1` 的**第 2 步「屏幕必须是醒的」是硬失败前置条件**,而它尝试的 `input keyevent 26` 唤醒在本机**不会成功**。所以跑验收前**必须人工点亮并解锁手机**,否则第 2 步直接 FAIL,而且后续所有视觉断言都会失去意义(见 P.14)。

> ⚠️ `android-acceptance.ps1` 里那条注释说「`input keyevent 26` 在 MIUI 上仍能唤醒屏幕」—— **就本机实测而言这句是错的**(实测未能唤醒)。当时通过的那一轮里设备本来就是 `Awake`,所以那条回退路径从未被真正走到。接手时以本节的实测为准。

### P.14 设备息屏锁屏时 `screencap` 返回**逐字节相同**的黑帧 —— 会让所有视觉检查真空通过

设备处于 `mWakefulness=Dozing` / `mDreamingLockscreen=true` 时,`screencap` 只返回全黑帧。危险的地方不在画面难看,而在**判据失效**:「没读到文字」与「没有任何可断言的内容」无法区分,于是所有视觉检查**真空通过**。实测后果:验收脚本报了一个干净的 PASS,而它的两张截图都是空白。

**确定性证据**:对 `D:\work2` 下那批可疑截图算 SHA256,发现 **9 个文件、9 个不同时刻、逐字节完全相同**(都是 19,233 B,共享同一个哈希);设备唤醒后的截图**每个哈希都不同**且大 3–5 倍。

所以脚本现在做两件事:**把屏幕状态提升为前置条件并硬失败**,并且**比对本次截图与上一张的 SHA256 —— 相同即判失败**(尺寸阈值只能说"可疑",哈希相同是"确定没重绘")。写新的设备端检查时请照抄这两条,不要退回按文件大小判断。

### P.15 `DocumentSaver` 原生插件的来龙去脉:上游丢了,我们补回来了

渲染层一直在调 `DocumentSaver`:`src/renderer/platform/filter_writer.ts` 有 **5 处** `AndroidDocumentSaver.saveFile({ sourceUri, suggestedName, mimeType })`,经 `src/renderer/platform/android_document_saver.ts`(`registerPlugin<…>('DocumentSaver')`)发出。

但 **Java 侧从没提交过** —— 上游用 `npx cap add android` 现场生成平台工程、不在仓库里保留原生源码,这个插件就这样丢了。后果:安卓端「导出会话/导出文件」在第一次调用时就失败。

现已补回:`android/app/src/main/java/jfyt/chatbox/app/DocumentSaverPlugin.java`,并在 `MainActivity` 手动注册(见 P.12)。行为是走 SAF 的 `ACTION_CREATE_DOCUMENT` 让用户选目标,然后**在本进程内**流式拷贝(`@capacitor/filesystem` 写出的临时文件在应用自己的 cache 里,用自己的 `ContentResolver` 直接读、不把 `file://` 交给别的应用,把授权面缩到只剩输出文档);用户取消时以 `SAVE_CANCELED` / `"Save canceled"` reject —— 这个**码与文案是 `filter_writer.ts` 里 `isSaveCanceledError()` 逐字匹配的**,改一处必须改另一处。

### P.16 非桌面端曾因「解析器选项列表为空」整体崩溃(已修,别改回去)

`DocumentParserSettings.tsx` 的 `ALL_PARSER_OPTIONS` 在移除 Chatbox AI 之后只剩 `local` 与 `mineru`,而**两项都被标了 `desktopOnly: true`** → 任何 `platform.type !== 'desktop'` 的环境过滤出**空数组** → `parserOptions[0].value` 抛 `TypeError: Cannot read properties of undefined (reading 'value')`,页面被错误边界接管。

- **安卓必然命中**(`type === 'mobile'`),**Web 版同样命中**(`type === 'web'`)—— 所以这是 Windows 定制留下的、当时没暴露的缺陷,不是安卓新问题
- `local` 被标 `desktopOnly` 本身就是错的:`MobilePlatform.parseFileLocally` 与 `WebPlatform.parseFileLocally` **都实现了**(走 `parseFileLocallyInBrowser`);只有 `mineru` 真的不可用

修法:纯逻辑抽到 `src/renderer/components/settings/documentParserOptions.ts`(`ALL_PARSER_OPTIONS` / `getAvailableParserOptions` / `resolveCurrentParserType`),`local` 恢复全平台可用,`resolveCurrentParserType` 对空列表做守卫,并新增 10 个用例的回归测试(含"列表永不为空"与"任一平台都不再提供 chatbox-ai")。

### P.17 `rimraf` 的 `glob` 选项在 Windows 上匹配不到 `**/*.js.map`

源起:Vite 把 sourcemap 写在每个 chunk 旁边(`renderer/js/*.js.map`),实测 **391 个 map 只删掉 2 个**。当时以为"恢复上游 `f0ab83a7` 那版(含 `**/*.js.map`)就好了"—— **实测不行,上游那版在 Windows 上同样是坏的。**

**根因**:`rimraf` 的 `glob` 选项直接委托给 `glob` 包,而 **`glob` 只认正斜杠**;`path.join()` 在 Windows 上产出反斜杠。于是反斜杠破坏了模式:

| 模式 | 传给 glob 的形态 | 结果 |
|---|---|---|
| `path.join(dir, '*.js.map')` | `...\renderer\*.js.map` | 无分隔符需要转换 → **能匹配** |
| `path.join(dir, '**/*.js.map')` | `...\renderer\**/*.js.map` | 反斜杠破坏模式 → **匹配 0 个** |

这精确解释了「只删掉 2 个」:main + preload 各一个平铺模式,388 个嵌套的 `js/*.map` 一个都没删 —— **而且是静默的,不报错**。

**修法**:不用 glob,改**递归目录遍历**(`fs.readdirSync(..., { withFileTypes: true })` + 显式后缀判断)。目录遍历没有路径语法歧义,不会像畸形 glob 那样"静默退化为零匹配";同时**输出删除计数**,让回归在构建日志里可见(实测 `deleteSourceMaps: removed 389 source map file(s)`)。

**这类坑的通用教训**:一个"静默匹配零个"的工具比一个报错的工具危险得多。凡是用 glob 的地方,都要问一句"它在 Windows 上拿到的是正斜杠吗?"。

**顺序上的连带要求**:`pnpm mobile:sync:android` = `build:renderer && delete-sourcemaps && cap sync android`,清理必须在 `cap sync` 前。历史上顺序对但 glob 坏,389 个 `.map` 直接进了 APK。

### P.18 Windows PowerShell **5.1** 的 `ValueFromRemainingArguments` 会让调用永久挂起而不报错

本机是 Windows PowerShell 5.1(没有 pwsh 7)。下面这种"看起来最自然"的转发任意参数写法:

```powershell
function Invoke-Adb {
  param([Parameter(ValueFromRemainingArguments = $true)][string[]]$Args) ...
}
```

在该版本上会让调用**永久挂起**(实测对照:同样的 `adb logcat -b crash -d`,经普通 `[string[]]` 参数**瞬间返回**,经 `ValueFromRemainingArguments` **永不返回**)。**对一个打算无人值守运行的脚本来说,静默挂死是最坏的失败模式。**

另一个坑:参数名 `$Args` 是函数内的自动变量,声明它会与之冲突。

现用写法:**收单个字符串参数,内部按空白拆分**:

```powershell
function Invoke-Adb {
  param([string]$AdbCommandLine)
  $parts = $AdbCommandLine -split '\s+' | Where-Object { $_ -ne '' }
  if ($Device) { & $adb -s $Device @parts 2>&1 } else { & $adb @parts 2>&1 }
}
```

### P.19 验收脚本的判据比被测对象更容易出错

`android-acceptance.ps1` 第一版给出的结论是**错的**,四个缺陷的根因全在**判据**上,不在被测应用。先怀疑脚本、再用对照实验定位,而不是去改被测对象:

| # | 症状 | 根因 | 修法 |
|---|---|---|---|
| 1 | 脚本**无限挂起** | 见 P.18 | 单字符串参数 + 内部拆分 |
| 2 | 假失败:`navigation callback was not registered` | `am start` 后固定等 8 秒不够;`appUrlOpen` 在 React 注册导航回调**之前**到达是正常现象,`triggerNavigation()` 会打印该警告 | 删掉这条弱判据;改为**等应用就绪**(轮询 logcat 里的 `SplashScreen.hide`)+ **用 OCR 验证最终落在哪个页面** |
| 3 | 假通过:19,233 B 空白截图判 `OK` | 见 P.14 | 屏幕状态提升为硬前置 + 两次截图 SHA256 比对 |
| 4 | 假失败:`crash buffer -- non-empty` | 崩溃缓冲里那条是**探测屏幕状态时我自己**跑 `svc power stayon true` 让 `com.android.commands.svc` 崩的记录,与应用无关;且 `logcat -c` **不会**清 crash buffer | 启动**前**快照 crash buffer,结束时只把**新增且含本应用包名**的条目判为失败 |

**教训**:一个"能跑完"的验收脚本,如果判据错了,比没有脚本更危险 —— 它会给出**确定的错误结论**。

### P.20 CDP 移动端脚手架也要按真实调用形状桩

无 SDK 也能验移动端 UI:把 `mobile_app` 产物起成静态站点,在 `<head>` 最前注入 Capacitor 桥桩,用无头 Edge + CDP 读真实 DOM。脚手架本身的坑(前四条已写进 `.tools/tooling/serve-mobile-build.mjs` 的注释,重走会浪费一小时):

1. **只设 `window.Capacitor` 无效** —— `@capacitor/core` 求值时会 `win.Capacitor = createCapacitor(win)` 覆盖它,并把平台定为 `'web'`。平台判定顺序是 `CapacitorCustomPlatform` → `window.androidBridge` → `'web'`
2. **只给平台不够** —— 插件只有通过 `cap.PluginHeaders` 才会走原生实现,没有 headers 时 Android 无实现可解析
3. **`getPlatform()` 返回 `'web'` 的后果是误导性的** —— SQLite 解析到 **web 实现**,报 `The jeep-sqlite element is not present in the DOM!`,应用在存储水合阶段就死,永远不挂载
4. **SQLite 桩必须是真实现** —— 全返回空结果会让存储迁移"写了版本号→读回来是空→要求重启"**无限循环**;实现内存版 `key_value(key,value)` 表即可(应用只用这一张表)
5. **Edge 必须独立进程启动** —— 用管道(`| Select-Object`)接 `msedge.exe` 的 stdout 会连带把浏览器杀掉,CDP 端口随即消失;要用 `Start-Process -PassThru`

### P.21 一个判据可以**在某个构建类型上永远失败**,也可以**永远不会失败**

对 release 包跑第一次验收时是 **17/18**,唯一失败项:

```
[12] FAIL: appUrlOpen -- no "App URL opened" in logcat
```

**查证过程(值得照抄)**:先问"这条日志本该从哪来",而不是去改应用。

1. 该字符串来自 `mobile_platform.ts` 的 `console.debug('App URL opened:', …)`
2. 应用日志走 `mobile_logger.ts` —— 它把内容写进**私有目录的 `files/chatbox-app.log`**(`Directory.Data`),**不写 logcat**
3. WebView 的 console **只有 APK 可调试时**才转发到 logcat。实测 `aapt2 dump badging`:
   - debug 包有 `application-debuggable`
   - **release 包没有这一行**
4. 对照实验(冷启动 + 清缓冲 + 投递深链)后,`App URL opened` / `Unhandled deep link` / `Navigation callback` **三条命中 0**,而应用明明正常处理了深链

结论:**这条断言在 release 包上不可能成立**,与深链是否工作无关。同一轮里第 13 步的 OCR 已经读到提供方列表 —— 功能是好的。

**同时发现的相反缺陷**:第 13 步的 OCR 落点判定写成

```powershell
if ($landed) { Pass … } else { Write-Host '  (OCR did not …)' }   # ← 只打印,不 Fail
```

即**读不到期望页面也不会失败** —— 深链若静默停在首页,脚本照样报 OK。这是**假通过**,比上一条危险得多。

**修法**:第 12 步去掉跨构建类型不成立的 logcat 断言(保留 `Unhandled deep link` 这一条 —— 它在任何构建上都成立),第 13 步把 OCR 落点升级为真正的判据并让它**能失败**。修完同一个 APK 得 **18/18,exit=0**。

**通用教训**:一条断言有两种坏法 —— **永远失败**(假失败,浪费时间去查没坏的东西)和**永远通过**(假通过,更危险)。写判据时对每一条问两句:*这个信号在被测的这个构建类型上真的会出现吗?* 以及 *它不出现时,我这条会不会 Fail?* 两条都答不上来,那条判据就是装饰。

### P.22 安全区变量**从未被填**过 —— 模块被编译期的 iOS 门控整块 tree-shake 掉了

**症状**:安卓端一切"正常" —— 没有报错、没有崩溃、没有日志,只是底部 Dock/输入区与系统手势条重叠、页面顶部内边距不对。**页面上看起来完全正常,只是某处静默失效。**

**根因**:`src/renderer/index.tsx` 里的安全区初始化原先写成了

```ts
if (CHATBOX_BUILD_TARGET === 'mobile_app' && CHATBOX_BUILD_PLATFORM === 'ios') {
  void import('./setup/mobile_safe_area')
}
```

`CHATBOX_BUILD_PLATFORM` 与 `CHATBOX_BUILD_TARGET` 都是**编译期内联的常量**,条件会被**常量折叠**,折叠的结论是"安卓构建里这个分支永远为假" → 动态 import 连同整个模块**被 tree-shake 掉**。于是 `--mobile-safe-area-inset-{top,right,bottom,left}` 这四个 CSS 变量**从头到尾没有被赋过值**,所有读它们的地方静默退化成空串。

**修法**:门控只留 `CHATBOX_BUILD_TARGET === 'mobile_app'`(iOS 与安卓都要安全区);`mobile_safe_area.ts` 同时监听 `keyboardWillShow/DidShow/WillHide/DidHide` 四个事件(必须**逐个**注册 —— `addListener` 每个事件名一个重载,传联合类型会 TS2769),并维护 `keyboardVisible` 标志。

**判据(两条都要)**

1. **产物侧**:构建产物里必须存在一个含字符串 `getSafeAreaInsets` 的 js chunk。模块被 tree-shake 时**连 chunk 都不会生成** —— 这比读代码强得多。
2. **运行时**:`getComputedStyle(document.documentElement).getPropertyValue('--mobile-safe-area-inset-top')` 非空(真机实测 `top: 35px`、`bottom: 16px`)。

**通用教训**:凡是"平台门控 + 动态 import + 编译期常量"三者同时出现的地方,都要回到**产物**里确认代码真的还在。**源码里写着 ≠ 构建后还在。**

---

### P.23 Android 15 / targetSdk 35 的键盘**不会 resize 窗口** —— 底部弹窗被 IME 盖住

**症状**:点开底部输入框,输入法弹出,弹窗下半部分(含刚聚焦的输入框)被键盘挡住,整个弹窗原地不动。

**两层根因,第一层就会让人误判:**

**第一层 —— 键盘弹了,但视口没变。** 实测数据:

```
mInputIsViewShown=true          ← 键盘确实弹了
window.innerHeight = 904        ← 与键盘前完全一样
```

键盘弹了而视口没变,所以弹窗的 `85vh` 与 `bottom-0` 都还是老值。**只有"键盘是否弹出"这一条信号会骗人**,必须同时测视口。

**第二层 —— `windowSoftInputMode` 不是原因。** 合并后的 manifest 里 `MainActivity` **只有** `theme/label/name/exported/launchMode/configChanges`,没有任何 window 属性(用 `aapt2 dump xmltree --file AndroidManifest.xml` **从 APK 读**,不要只看源码)。`android:windowSoftInputMode="adjustResize"` 确实进了 APK(合并后取值 `0x10`),**但没有用** —— 因为 Android 15 在 `targetSdk 35` 下强制 edge-to-edge(`EDGE_TO_EDGE_ENFORCED`),IME 以**可消费的 inset** 到达,不再表现为窗口 resize。`adjustResize` 与 `android.adjustMarginsForEdgeToEdge` 两条路都实测无效(后者甚至不在 Capacitor 的 `CapacitorConfig` 类型里,写了会 TS2353)。

**真正生效的修法**:Capacitor 键盘插件配置 `plugins.Keyboard.resizeOnFullScreen: true`。**实测**:`window.innerHeight` 904 → **519**,输入框 `761–817` → `376–432`。

**判据**:键盘弹出前后各读一次 `window.innerHeight`,**数字必须变**。不变就是没修好,不管代码看起来多对。

---

### P.24 手势返回**先被原生历史回退吃掉**,顶层弹窗不关

**症状**:在一个小屏弹出层(如"搭档设置")上用手势返回,关掉的不是这个弹层,而是**直接退到上一级路由**,弹层还留在屏幕上。

**根因(两条叠加)**

1. **Capacitor 的语义是"要么全给原生、要么全给 JS"**:只要注册了**任意一个** `backButton` 监听器,原生默认的 `webView.goBack()` 就被**禁用**;而且**没有优先级参数**,所有监听器都会被调用。想"只处理一部分返回、剩下的交回原生"这种直觉写法并不存在。
2. 于是要在 JS 侧自己重建优先级链,而这个链必须**显式覆盖三种情形**,漏一种就会出现上面那个症状:顶层弹层 → `window.history.back()` → 到根了才 `App.exitApp()`。

**修法**:新建 `src/renderer/platform/android_back_button.ts`,对外暴露 `registerBackInterceptor(fn)` / `hasBackInterceptor()` / `pushSentinelEntry()` / `handleBackPress(canGoBack)` / `installAndroidBackButtonHandler()`;优先级 = **顶层弹层 → 路由回退 → pushState 哨兵 + `App.exitApp()`**。

- `AdaptiveModal.tsx`(被 **107 处**调用)统一挂上:小屏 + 已打开 + `isTopOverlay` 时注册拦截器(动态 import,避免进桌面包)
- "是不是最顶层弹层"由 `Overlay.tsx` 导出的 `useOverlayManager(opened)` 判定 —— 它原先只用于 ESC 门控,顺手复用
- `mobile_platform.ts` 的构造函数里动态 import 并安装该处理器

**判据**:顶层弹层打开时按返回 → **弹层关、路由不动**;没有弹层时按返回 → 正常回退;已在根路由 → 退出应用。

**连带回归(改这里要记得)**:`CompressionModal.test.tsx` 里 `vi.mock('../layout/Overlay')` 必须补上 `useOverlayManager: () => true`,否则该文件 3 个用例失败(这是新增依赖带来的,不是基线失败)。

**验证的坑**:MIUI 禁止 `adb shell input`(见 P.13),所以**返回键这一条无法用 adb 注入自动验证** —— 单元测试(7 个用例,已用**变异测试**验证"有牙":把 `handleBackPress` 换成空实现会让 6/7 失败)+ **人工按一次**才是可行的证据组合。

---

### P.25 临时拼的判据也会"永远通过" —— `$LASTEXITCODE` 被后一行输出吃掉

**症状**:改完代码跑类型检查,输出里明明有一堆 `error TS2345`,但我这一轮的结论是"tsc 通过"。差一点把一个带类型错误的改动当成干净的。

**根因**:我为图省事写成

```powershell
& "$node22\node.exe" ...\typescript\bin\tsc --noEmit
"TSC_EXIT=$LASTEXITCODE"     # ← 这是一行普通输出，不是命令
```

`$LASTEXITCODE` 取到的确实是 tsc 的 `2`(输出里就印着 `TSC_EXIT=2`),但**整个 pwsh 进程的退出码变成了 0**,因为我最后执行的语句是字符串输出。而我看的是 harness 报的 `[exit code: 0]`、没细看输出里那个数字 —— 于是"检查通过"这个结论**完全来自一个被自己覆盖掉的信号**。

真实错误是接口加方法后 mock 没跟上:

```
src/renderer/app/createRendererApplication.test.ts(165,53): error TS2345:
  Property 'ensureQuitOnClose' is missing in type '{ ensureShortcutConfig: ...; }'
```

修法是给 `RendererSettingsEffectsHost` 加方法后,把**所有** mock 一起补齐(`createRendererApplication.test.ts`、`settingsStore.persist.test.ts`)。

**判据**:退出码先存进变量,再做任何输出。

```powershell
& "$node22\node.exe" ...\typescript\bin\tsc --noEmit
$code = $LASTEXITCODE          # 先存起来
if ($code -ne 0) { "TSC FAILED ($code)"; exit 1 }
"TSC OK"
```

**通用教训**:这是 P.21 的另一个实例,只不过这次"永远通过"的判据**不是仓库里的脚本,而是我自己临时拼的一行命令**。越临时的判据越没人审 —— 而它偏偏常常是你唯一会看的那个信号。所以:一条命令里只要既跑检查、又打印别的东西,退出码就必须**先存进变量**;看到 `[exit code: 0]` 时,也要确认那个 0 确实来自检查本身。

---

### P.26 用探针观测应用内部状态的两个陷阱 —— 都会给出**确定的错误结论**

验「完整提示词」功能时,我连续两次被自己的探针骗了,两次都得出"功能没生效"的结论,而功能其实是好的。

**陷阱一:动态 import 的模块 URL 不对 → 你拿到的是另一个模块实例**

vite dev 的模块 URL 以 **renderer root** 为根(`/@fs/<绝对路径>` 也可以);写成 `/src/renderer/...` 是 404。更阴的是:`/@fs/...` **能加载成功**,但那条 URL 与内部解析出的模块 id 不同 → vite 给出**第二个模块实例**。于是探针读到的是一个全新的空 store:

```js
const mod = await import('/@fs/C:/.../src/renderer/stores/promptPreviewStore.ts')
mod.usePromptPreviewStore.getState().bySessionId // → {} —— 看起来"什么都没记录"
```

应用真正在用的那个实例里其实有数据。**判据:探针读到的状态与应用自身表现不一致时,先怀疑"这是不是一个实例"**,别急着怀疑被测代码。可靠的替代判据是**从 UI 反推**(按钮 disabled 与否、菜单项是否可点),或者让代码自己打印日志(见陷阱二)。

**陷阱二:异步链路有延迟,等太短就是假失败**

新对话页发送后,记录要等生成准备(`prepareAgentGenerationHarness`)跑完才写入。我**等 6 秒**看到按钮还是灰的,就下了"这条路径没记录"的结论;再等 8 秒,日志出现了、按钮也亮了。同一件事,"等 6 秒"和"等 14 秒"给出相反结论。

**可靠做法**:给关键链路留一条**应用自己打的日志**,再用 `cdp-console.mjs` 抓。`promptPreviewStore.record` 里的那行就是为此加的:

```powershell
& "$node22\node.exe" .tools\tooling\cdp-console.mjs 2>&1 | Select-String 'prompt-preview'
# [debug] [prompt-preview] recorded 2 system segment(s) + 0 reminder(s) for session 5c8320a4-…
```

它一条就同时回答了"有没有记录""记在哪个 key 上",比任何外部探针都直接。注意 `cdp-console.mjs` 会**回放 attach 之前的条目** —— 只看本次操作就先 `location.reload()` 清一次。

**教训(与 P.19 / P.21 同一条线)**:越临时的观测手段越没人审。当探针告诉你"功能没生效"时,先花一分钟证明**探针能看到真相** —— 拿一个已知必然会出现的信号(刚发出去的消息、必然存在的元素)校准它,再下结论。

---

## 2. 验证方法与工具

`.tools/tooling/` 下的脚本都是可复用的,不依赖本次会话:

### 2.1 桌面 / Windows

| 脚本 | 用途 |
|---|---|
| `cdp-eval.mjs` | 通过 Chrome DevTools 协议读写运行中的应用 DOM(可强制视口;**已扩展 `--mobile` / `--dsf`,并支持 `CDP_URL_PATTERN`**) |
| `cdp-expressions/*.js` | 现成的页面表达式(设置页导航、模型提供方列表、元数据说明展开;`probe-mobile-*.js` 系列是移动端探针) |
| `capture-ui.mjs` | CDP 截图(输出到 `.tools/evidence/shots/`) |
| `ocr.ps1` | Windows 内置 OCR(中英),用于本模型无法读图的场合 |
| `capture-window.ps1` / `list-windows.ps1` | 枚举并抓取原生窗口,排查窗口可见性 |
| `read-asar-pkg.mjs` | 不解包直接读 asar 内的 `package.json` |
| `verify-identity.cjs` | **复现 electron-builder 自身的命名逻辑**,预测安装目录/exe 名/发布者/userData + 交叉校验卸载脚本里的协议名 |
| `find-in-binary.cjs` | 在二进制里查字符串(UTF-16LE / UTF-8),验证是否编译进安装包 |
| `snapshot-install.ps1` | **快照安装/卸载会碰到的所有位置**(目录、注册表、协议、快捷方式、userData),两次快照 diff 就是残留清单 |
| `fetch-issue.py` | 抓取 GitHub issue 页面并转成 Markdown(REST API 在本网络返回 403,故走页面内嵌 JSON);第三个参数可附加一段本地说明 |
| `fetch-doc.mjs` | 文档抓取(HTML→Markdown),核对官方工具链要求 |
| `install.ps1` | 一键装依赖(含工具链与镜像) |

### 2.2 安卓

| 脚本 | 用途 |
|---|---|
| `verify-android-identity.cjs` | 安卓身份与深链 scheme 交叉校验(8 项)。深链部分**解析 intent-filter 区块**,要求 `VIEW`+`DEFAULT`+`BROWSABLE` 齐备且 scheme 匹配,并检测重复 filter —— 已用**变异测试**(抽掉 `BROWSABLE`)验证它真的会 FAIL,不是橡皮图章 |
| `android-acceptance.ps1` | **真机/模拟器端到端验收**:安装 → 包存在 → 启动 → 进程存活 → 前台 → 截图(校验 PNG 魔数 + 与上一张哈希比对) → 崩溃扫描 → 深链 4 项(scheme 已注册 / 已投递 / 未报 unhandled / OCR 确认落在哪一页) → 数据目录 → 卸载 → 确认零残留 → 复装复启 → 最终卸载。**退出码 0/1,可当发布闸门**;`-Untrusted` 跳过破坏性步骤。用法:`-Device <adb serial>`、`-Apk <path>`(默认 debug 包)、`-DeepLink <url>` |
| `serve-mobile-build.mjs` | 起静态站点 + 注入 Capacitor 原生桥桩(平台 / custom platform / PluginHeaders / nativePromise / 状态化 SQLite),供无 SDK 的 DOM 验证 |
| `cdp-console.mjs` | 抓控制台与未捕获异常(CDP 会回放 attach 之前的条目,故能诊断"已经崩掉的页面") |
| `verify-deeplink-on-device.mjs` | 用 CDP 直连**真机 WebView**,复测深链 URL 解析行为(用来对比不同 WebView 版本) |
| `scan-apk-exclusions.mjs` | **解包 APK** 扫描禁用字符串(编译后 web bundle + 资源表),而不是只读源码 —— 因为压缩、代码分割、资源打包才决定什么真正进了产物 |
| `dump-prompt-assembly.ts` + `vitest.prompt-assembly.config.ts` | prompt 组装 4 CASE 证据生成器(桌面 / 移动端两种构建标志各跑一次) |

### 2.3 复现两端验证的正确方法

**Windows 安装/卸载残留:**

```powershell
$ps = "C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe"
& $ps -File .tools\tooling\snapshot-install.ps1 -Out .tools\evidence\before.txt
# 安装 → 启动一次（协议注册发生在运行时）→ 卸载
& $ps -File .tools\tooling\snapshot-install.ps1 -Out .tools\evidence\after.txt
Compare-Object (Get-Content .tools\evidence\before.txt) (Get-Content .tools\evidence\after.txt)
```

静默安装/卸载:`Setup.exe /S`、`Uninstall <name>.exe /allusers /S`(需已提权的 shell,否则弹 UAC)。
**改打包身份后请务必跑一遍** `verify-identity.cjs`。

**安卓真机验收**(先人工点亮并解锁屏幕,原因见 P.13):

```powershell
& "C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe" `
  -File .tools\tooling\android-acceptance.ps1 -Device 248311d1
```

**prompt 注入证据**(桌面 / 移动端各一遍,两条都要跑,见 `.tools/evidence/PROMPT-DUMP-STATUS.md`):

```powershell
$repo='C:\Users\Administrator\Desktop\work\chatbox-custom'; $node22="$repo\.tools\node22"; Set-Location $repo
Remove-Item Env:CHATBOX_BUILD_TARGET,Env:CHATBOX_BUILD_PLATFORM -ErrorAction SilentlyContinue
& "$node22\node.exe" "node_modules\vitest\vitest.mjs" run --config .tools/tooling/vitest.prompt-assembly.config.ts
$env:CHATBOX_BUILD_TARGET='mobile_app'; $env:CHATBOX_BUILD_PLATFORM='android'
& "$node22\node.exe" "node_modules\vitest\vitest.mjs" run --config .tools/tooling/vitest.prompt-assembly.config.ts
```

### 2.4 窗口关闭行为(叉号 / Alt+F4)怎么验

`quitOnClose` 这种"点叉号到底退不退"的行为只能跑起来验,而且**两种设置各验一遍**才说明判据有牙:

```powershell
# 1) 带 CDP 端口启动 dev（package.json 里已有现成 script：start:cdp）
& "$node22\pnpm.cmd" run start:cdp

# 2) 点 WindowControls 里真实的「×」（表达式用 --file 传，见下面第 3 条）
& "$node22\node.exe" .tools\tooling\cdp-eval.mjs --file <点关闭按钮的表达式> --viewport 1280x900

# 3) 两条判据合起来才分得清"退出"和"只是隐藏"
@(Get-Process electron -ErrorAction SilentlyContinue).Count        # 退出 = 0；转托盘 = 仍 > 0（实测 5 → 3）
((Invoke-WebRequest http://127.0.0.1:9333/json -UseBasicParsing).Content | ConvertFrom-Json |
  Where-Object { $_.type -eq 'page' }).Count                       # 转托盘时 = 0：窗口是真销毁，不是 hide()
```

三个坑,重走会各浪费十几分钟:

1. **设置页是 hash 路由**(`#/settings`)。`history.pushState` + `dispatchEvent(new PopStateEvent('popstate'))` 会让 URL 变、**页面不动** —— 必须用 `cdp-eval.mjs --click "设置"` 走真实点击
2. **设置页右上角那个 `×` 是关设置弹层的**,不是窗口按钮。要先 `location.hash = '#/'` 回到聊天页,`.controls` 里的三个按钮才是窗口控制(最小化 / 最大化 / 关闭)
3. **表达式用 `--file` 传**:`cdp-eval.mjs` 注释里 "avoids every layer of shell quoting" 是实测结论 —— 内联表达式会被 shell 咬坏,报 `SyntaxError: Invalid or unexpected token`

### 2.5 在应用里做端到端操作(填表 / 发送 / 抓日志)

比截图更硬的证据是"真的点下去、真的发出请求"。这一轮验「完整提示词」用的手法都可复用:

```powershell
& "$node22\pnpm.cmd" run start:cdp                                    # 带 CDP 端口启动
& "$node22\node.exe" .tools\tooling\cdp-eval.mjs --file <表达式文件> --viewport 1280x900
& "$node22\node.exe" .tools\tooling\cdp-eval.mjs --shot <out.png> --viewport 1280x900
& "$node22\node.exe" .tools\tooling\cdp-console.mjs                   # 抓控制台(含 attach 前的回放)
```

**往 React 受控输入框里填值**:必须用原生 setter + `input` 事件,否则 React 的 value tracker 会吞掉 `onChange`(值进了 DOM、state 没变):

```js
const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set
setter.call(el, 'text')
el.dispatchEvent(new Event('input', { bubbles: true }))
```

**四个坑**:

1. **别按 placeholder 找字段**:页面上第一个 `textarea` 往往不是你要的那个(聊天输入框、搜索框都在)。用 `<label for=...>` 关联定位,或取到候选后核对 tag/属性 —— 我按"placeholder 不等于描述"筛,结果选中的是页面第一个 textarea,标题填上了、正文是空的。
2. **`el.click()` 不一定触发提交**:实测点 `[data-testid=message-send]` 毫无反应,而在输入框里派发 `keydown Enter` 有效(`dispatchEvent` 返回 `defaultPrevented: true` 就说明应用接管了这个事件)。
3. **点卡片要先往上找可点击祖先**:`--click` 只匹配 `button,a,[role=button]`,搭档卡片是 `div`(靠 `cursor: pointer` 表达可点),得自己沿 `parentElement` 往上找。
4. **没有可用模型时消息根本发不出去**:dev 环境若没配任何 provider,模型选择器显示「没有可用的合格模型」,发送被直接拦住 —— 提示词组装压根不会跑。要端到端验会话侧得先有模型(临时塞个假 provider 也行:请求会 401,但 `prepare` 已经跑完、记录已经写入)。

**工具链铁律**:用 `$repo\.tools\node22\node.exe`,**别用系统 Node 24**(`.npmrc` 里 `engine-strict=true` 会拒);**别试 `& pnpm.cmd`**(corepack 路径解析会炸),直接调 `node_modules\vitest\vitest.mjs` / `node_modules\typescript\bin\tsc` / `node_modules\@biomejs\biome\bin\biome`。

---

## 3. 产物明细

### 3.1 Windows 安装包

**产物集中在 `artifacts/`**(该目录被 `.git/info/exclude` 排除,**不进版本库**;`release/build/` 每次打包会被清空,这个目录不会):

| 文件 | 说明 |
|---|---|
| `Chatbox_by_JFYT-1.23.3-Setup.exe` | 安装包,**同时含 x64 与 arm64**,245,099,604 B(233.7 MB) |
| `...Setup.exe.blockmap` | 增量更新用 |
| `alpha.yml` | electron-builder 更新元数据 |
| `README.md` | 该目录的说明 |

SHA256:`CF17C7A98F854162A6551204DB65DC9AAF978902BF15E2CDD4D81BB88497BAF1`

> 📌 **这一版含三处 Windows 端定制**:`51d1cf38` 的 `quitOnClose`(点叉号退出应用)、`8437a7a9` 的「完整提示词」预览、`c6b10881` + `cee57a73` 的 About 页定制身份。
> 更早两版(245,106,189 B / `BBAEE55F…`、245,077,866 B / `8C9D541E…`)都**已被覆盖**,`artifacts/` 里现在只有最新版。
> 这一版比上一版**小 6.5 KB** —— About 页那次删掉了 `UpdateSection` 家族的 151 行死代码,净减 178 行。

免安装版(x64)在 `release/build/win-unpacked/`;arm64 免安装版已删(安装包里仍含 arm64)。

### 3.2 安卓 APK

**产物集中在 `artifacts/`**(该目录被 `.git/info/exclude` 排除,**不进版本库**)。构建中间产物在 `android/app/build/outputs/apk/` 下,也被 `android/.gitignore` 排除;`release/build/` 每次打包会被清空,这两个目录不会:

| 种类 | 位置 | 字节 | SHA256 |
|---|---|---|---|
| **release(已签名,发这个)** | `artifacts/Chatbox_by_JFYT-1.23.3-android-release-signed.apk` | **34,033,491**(32.45 MB) | `DB67815F383C346C8753804C5C762EE2E80C187854F868F6EB4F7920C500CC6B` |
| debug(排查用) | `artifacts/Chatbox_by_JFYT-1.23.3-android-debug(不要分发).apk` | **52,644,325**(50.21 MB) | `4B024202D7481AF13BAA8682D32288F76624BD6A95C4DCF29B9EE5D2D06CCCBA` |
| 构建中间产物 | `android/app/build/outputs/apk/{release/app-release.apk, debug/app-debug.apk}` | 同上 | 同上 |
| 交付副本 | `D:\work2\delivery\Chatbox_by_JFYT-1.23.3-{release-signed,debug}.apk` | 同上 | 同上 |

签名:release 用本仓库自己的密钥(`F1:22:CC:56:…`,见 5.3);debug 用 debug key(`4D:E7:24:13:…`)。两者不同 = release 没被 debug key 顶替。

> 📌 **现在这个 release 包 = 修完三个安卓缺陷之后、并且含本轮共享代码改动的那一版**(安全区变量未填、键盘遮弹窗、返回键关错层,见 P.22–P.24;再加上关闭按钮开关、提示词预览、About 页定制身份 —— 后两者是共享 renderer 代码,安卓端自动生效)。
>
> ⚠️ **本轮这个安卓包没有跑真机验收。** 改动只落在共享 renderer 层,用户明确表示这次不用测、由他稍后自测。所以 3.3 章那个「18/18 通过」属于**上一版**,别把它的覆盖率套到这一版上。
>
> 更早两版(34,027,521 B / `2AAF171F…`、34,024,502 B / `D1CE354E…`)都已**被覆盖**,`artifacts/` 与 `D:\work2\delivery\` 两处现在都是最新版。要旧包得从这两处之外的历史副本取,别以为磁盘上还有。

**签名方案实测是 v1 + v2**(`apksigner verify --print-certs -v`):`v1=true`、`v2=true`、**`v3/v3.1/v4=false`**。对 `minSdk 23` 覆盖是完整的(Android 5.x/6.0 走 v1,7.0+ 走 v2),但**缺 v3 就没有签名密钥轮换能力**(key rotation 依赖 v3 lineage)—— 将来若密钥泄露或丢失,只能换 `applicationId` 重发。

**本轮三个修复在 APK 侧的硬证据**(与上一版逐项对照,`.tools/evidence` 无存档时用下面两条命令复现):

| 判据 | 上一版 | 本版 |
|---|---|---|
| 含 `getSafeAreaInsets` 的 js chunk | **0 命中**(模块被 tree-shake) | **2 个**:`js/mobile_safe_area.Dc0g766J.js`(1834 B)+ `js/web.BniWUytp.js`(447 B),且入口 `index.Cq0kmC-O.js` 的 `__vite__mapDeps` 已引用它 |
| `MainActivity` 的 `windowSoftInputMode` | **清单里没有这个属性** | `0x00000010`(= `adjustResize`) |
| `__dshPressBack` 调试钩子 | 0 | 0(保持干净,不是本轮清理) |
| `assets/public` 里 `.map` | 0 | 0 |
| 入口 chunk | `index.DXd1HgeG.js` | `index.Cq0kmC-O.js`(已重建) |

> ⚠️ **`EDGE_TO_EDGE_ENFORCED` / `FIT_INSETS_CONTROLLED` 在 APK 清单里查不到,这是正常的** —— 它们不是 manifest 属性,而是 androidx `WindowCompat` / `EdgeToEdge` 的 API 概念;Android 15 在 `targetSdk 35` 下边到边是**默认强制**、无需声明(要退出反而得写 `android:windowOptOutEdgeToEdgeEnforcement`,本清单**没有**写)。所以"键盘修复"在 APK 静态侧**能站住的证据只有上表前两行**;P.23 那条根因(IME 以可消费 inset 到达)**无法静态取证**,只能设备端量 `window.innerHeight`(实测 904 → 519)。


**`app-release-unsigned.apk` 已经不存在了** —— 配置签名后 `assembleRelease` 直接产出 `app-release.apk`。历史上那份 unsigned 包是 46,799,448 B,`EBADD010…`,只作历史记录保留在这份文档里,磁盘上已没有。release 体积从 44.63 MB 降到 32.45 MB 的主因就是 sourcemap 清理真的生效了(见 P.17)。

复核命令(重算 `artifacts/` 里两个 APK 的哈希):

```powershell
Get-ChildItem "$repo\artifacts" -Filter *android*.apk |
  ForEach-Object { "{0}`n  {1} B  {2}" -f $_.Name, $_.Length, (Get-FileHash $_.FullName -Algorithm SHA256).Hash }
```

两个包的 `aapt2 dump badging` 一致:`package: name='jfyt.chatbox.app' versionCode='1023003' versionName='1.23.3'`、`application-label:'Chatbox by JFYT'`、`minSdkVersion:'23'`、`targetSdkVersion:'35'`。

### 3.3 哪些验收项**已经实测通过**

| 验收项 | 结论 | 证据 |
|---|---|---|
| 身份交叉校验 | **8/8**(appId 与 Windows 一致、合法包名、strings/gradle/manifest 三处一致、深链 scheme 与 `deep-link.ts` 一致) | `verify-android-identity.cjs` |
| 深链真实编译进 APK | ✅ 两条独立证据:manifest-merger 报告 + `aapt2 dump xmltree` 读出 `scheme="jfyt-chatbox"` 且同 filter 内有 `VIEW`+`DEFAULT`+`BROWSABLE` | 报告 §10.2 |
| 身份校验脚本本身有牙 | ✅ 变异测试(抽掉 `BROWSABLE`)→ `FAIL  deep-link scheme is not routable`,`7/8 checks passed (exit 1)`;还原后 8/8、`git diff` 为空 | 报告 §10.3 |
| **真机端到端验收(18/18,两种构建各一轮)** | ✅ **exit=0**:安装 → 包存在 → 启动+renderer 就绪 → 进程存活 → 前台 → 截图 → 崩溃扫描空 → 深链 4 项(scheme 已注册 / 已投递 / 未报 unhandled / **OCR 确认落在提供方设置页**) → 数据目录 → 卸载 → 零残留 → 复装复启 → 最终卸载。debug 包 61.9 s 通过(`.tools/evidence/android-acceptance-final.log`);**release 包 2026-09-20 复测同样 18/18** | 两条日志 + 见本篇 3.3 |
| 深链端到端 | ✅ 第 13 步 OCR 读出 `OpenAI / Gemini / Claude / DeepSeek / …` 与「设 置」—— 深链真的把应用导到了 `/settings/provider` | 同上 |
| 网络隔离 | ✅ `chatboxai.app` 请求从 **29 次 → 0 次**,探针里 `externalHosts` 只剩第三方 `models.dev`(用户决定保留) | 报告 §3 |
| 移动端真实 DOM | ✅ 应用完整挂载;`Chatbox AI` 字样、升级 CTA、敌意域名文本**均不存在**;设置导航里 mcp / 知识库 / 技能 / agent 模式**四项全部不存在**;提供方列表不含 Chatbox AI | 报告 §6.2 / §6.4 |
| 文档解析器默认值 | ✅ UI 实测值 = `local`(中文显示「内置解析」),错误边界不再接管 | 报告 §6.5 |
| APK 产物字符串审计 | ✅ 解包 1,335 个 zip 条目、扫描 594 个:命中项已逐条定性为死常量/文案/不可达;第四批改动后 `static.chatboxai.app` 与 `docs.chatboxai.app` **0 命中** | 报告 §11 / §15.1-15.2 |
| sourcemap 清理 | ✅ 从「删 2 个、残留 391 个」变为 `deleteSourceMaps: removed 389 source map file(s)`;当前 `assets/public` 里 `.map` = 0 | 报告 §15.3 |
| prompt 注入修复(桌面 + 移动端) | ✅ 4 个 CASE 的 `identical` 全为 `false`,OFF 分支五个注入标记全为 0;两份证据逐行 diff 仅 17 行且全部可解释 | 报告 §3.1 / `PROMPT-DUMP-STATUS.md` |
| 类型检查 | ✅ `pnpm run check` exit 0 | — |
| 全量测试零新增失败 | ✅ 失败集合与基线逐条一致(见 P.1) | `full-suite-final.log` |
| **三个安卓缺陷的修复真的进了产物** | ✅ 与上一版逐项对照:`getSafeAreaInsets` chunk **0 → 2 命中**、`MainActivity` 的 `windowSoftInputMode` **从无到 `0x10`**;`__dshPressBack` 双版皆 0 | 本篇 3.2 的对照表 |
| 安全区四变量运行时非空 | ✅ 真机 `getComputedStyle` 实测 `--mobile-safe-area-inset-top` = `35px`、`--mobile-safe-area-inset-bottom` = `16px` | CDP 探针 |
| 键盘真的 resize 视口 | ✅ 真机实测 `window.innerHeight` **904 → 519**,输入框 `761–817` → `376–432` | `kb-resize-test.mjs` |
| 返回键关顶层弹层 | ⚠️ 单元测试 7/7(**变异测试**验证"有牙")+ **用户人工实测确认**。**未能自动验证** —— MIUI 禁止 `adb shell input keyevent 4`(见 P.13) | `android_back_button.test.ts` + 用户确认 |

**release 包已跑完整验收:18/18,exit=0(2026-09-20 复测)。** 签好名的 release APK 走完了 `android-acceptance.ps1` 全流程 —— 安装 → 启动 → 深链落到提供方设置页(OCR 三个锚点 `OpenAI`/`Ollama`/`SiliconFlow` 同时命中)→ 卸载零残留 → 复装复启 → 最终卸载。命令:

```powershell
& "C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe" `
  -File .tools\tooling\android-acceptance.ps1 -Device <serial> `
  -Apk artifacts\Chatbox_by_JFYT-1.23.3-android-release-signed.apk
```

两个前提:先**人工点亮并解锁屏幕**(见 P.13),并且由于 release 与 debug 签名不同,**安装前要先卸载另一个**。

> 历史:第一次对 release 跑该脚本时报 **17/18**,唯一失败项是「logcat 里没有 `App URL opened`」。查证后确认那是**判据缺陷而非应用缺陷**(release 包不可调试,该日志不进 logcat),修掉判据后同一个 APK 得 18/18。详见 P.21。

**本轮(修完 P.22–P.24 之后)又对 release 包跑了一轮完整验收:18/18,exit=0。** 原始日志 `.tools/evidence/android-acceptance-release-2026-09-20-round3.log`,被测包就是上面那个 `2AAF171F…`。关键几行原样:

```
[1] Preconditions
  size   : 34,027,521 B (32.45 MB)
  sha256 : 2AAF171FB77447F37A45083C6D6F7116B3F4DCB3EA34637C2B93024797EA1C8D
  device : 248311d1    model 24069RA21C  sdk=35  abi=arm64-v8a
[8] Screenshot          89,262 B  png=True  sha256=11C425C4EADF5176
[13] Deep link: screenshot + OCR of where it landed
  148,208 B  sha256=FF867CFD69ED2BDD   (differs from the launch screenshot)
    OpenAI / Gemini / Claude / DeepSeek / MiniMax Global / SiliconFlow / OpenRouter / Ollama …
    设 置                                                              + 添 加
  OK: OCR shows the provider settings screen (OpenAI, Ollama, SiliconFlow)
[16] Uninstall left nothing behind   OK: package gone / data directory removed
ACCEPTANCE PASSED - all steps succeeded
```

两点关于这轮的如实说明:

1. **第 14 步「数据目录」在 release 包上必然跳过** —— `run-as: package not debuggable`。脚本已把它标为 not fatal,这不是判据退让:检查数据目录归属需要 debuggable,release 包天生不可调试。**release 包上"数据目录"这条实际未被覆盖**。
2. **验收后设备已恢复原状**:跑之前卸掉了 debug 包(release 与 debug 签名不同,不能共存),跑完把 `artifacts/…-debug(不要分发).apk` 覆盖装回去了。官方版 `xyz.chatboxapp.chatbox` 全程未被触碰(它的数据目录连 `adb shell ls` 都是 `Permission denied`,本来也读不到)。

> ⚠️ 这轮**仍然没能自动验证"返回键关顶层弹层"** —— MIUI 禁止 `adb shell input keyevent 4`(P.13),没有别的注入手段。要复验只有人工按。脚本的第 1–18 步里没有任何一步覆盖它,别把"18/18 通过"误读成"三个修复都自动验过了"。

### 3.4 Windows 完整安装/卸载实测结果(已跑通,不是静态推断)

| 环节 | 结果 |
|---|---|
| 静默安装 `/S` | exit 0,11.9 s |
| 安装目录 | `C:\Program Files\Chatbox_by_JFYT`(464 MB) |
| per-user 回退位置 | **ABSENT** —— 证实 `perMachine: true` 生效 |
| 控制面板条目 | `Chatbox_by_JFYT 1.23.3`,**Publisher = 江风易天&DeepSeek** |
| 卸载 GUID | `61a0f78d-4458-5bd2-a2e1-afe26355fcad`(官方为 `bd4f3b30-…`)→ 独立产品 |
| 快捷方式 | 公共桌面 + 开始菜单各一个 `Chatbox_by_JFYT.lnk` |
| 与官方版共存 | ✅ 官方 `Chatbox 1.22.4` 条目/快捷方式/协议**全部未受影响** |
| 启动日志 | `URL Scheme registered: jfyt-chatbox://`、技能远端同步已关、更新检查已关、**日志中零 `chatboxai.app` / `google-analytics` 字样** |
| 静默卸载 | exit 0,3 s,安装目录清除 |
| **卸载残留** | **与安装前快照逐行 diff 完全一致(零残留)**,含运行时注册的协议项 |

证据文件:`.tools/evidence/install-before.txt` / `install-after.txt` / `install-after-uninstall-fixed.txt`。
(`install-after-uninstall-BEFORE-FIX.txt` 是修复前的快照,保留了协议残留,可作为那个 bug 的证据对照。)

**注意**:`%APPDATA%\jfyt.chatbox.app` 在卸载后**会保留** —— 这是预期行为(卸载器不删用户数据,否则会丢配置与对话)。需要彻底清理时手动删除该目录。

---

## 4. 待办

| # | 事项 | 说明 |
|---|---|---|
| 1 | Windows 安装包**未签名** | 需设 `SM_API_KEY` + `SM_KEYPAIR_NAME`(SSL.com eSigner);钩子 `custom_win_sign.js` 已就位。未签名时 Windows SmartScreen 会拦截提示 |
| 2 | 提交前先 `git status --porcelain` 确认密钥不在列表里 | `android/keystore.properties` 靠 `.gitignore` 挡着,但它一旦被误提交,泄露的是这个 `applicationId` 的签名密钥。**别顺手 `git add -A` / `git add -f`** —— 逐条列文件名,或先看一眼 status 输出 |
| 3 | ~~release APK 未跑完整验收~~ **已完成两轮** | 2026-09-20 两轮均 **18/18,exit=0**:修复前一轮 + 修完 P.22–P.24 之后一轮(后者日志 `.tools/evidence/android-acceptance-release-2026-09-20-round3.log`)。这一条留在这里是为了记录 `android-acceptance.ps1` 的判据曾被修过两次(见 P.21)—— 若将来改判据,记得对**两种构建类型**各跑一遍 |
| 4 | 安卓端窗口标题与图标仍是 Capacitor 生成的默认图 | `android/app/src/main/res/mipmap-*` / `drawable*/splash.png` 是 `cap add android` 生成的默认图标。用户此前对 Windows 图标明确表示**暂不换**,安卓端同此 |
| 5 | `models.dev/api.json` | 目前**唯一**残留的外部请求(第三方开源模型目录,提供模型选择器的补全信息)。用户已拍板**保留** —— 断掉不影响聊天 |
| 6 | `DocumentSaver` 只在单台设备验过 | 真机端到端**已实测通过**(见 P.15 与报告 §15.5):200,045 字节的导出文件与源文件 SHA256 逐字节一致,取消路径的 `SAVE_CANCELED` 契约也验过。未覆盖的是**其它 ROM** 的 DocumentsUI 变体,以及 Debug 之外构建类型的回归 |
| 7 | 安卓端被断掉的三个旧联网行为 | `useVersion` 的版本检查、`RemoteDialogWindow` 的远程弹窗、`useCopilots` 的搭档列表现在都在**数据层早返回**(调用点与 UI 都还在)。要恢复只需删掉那一行 early return,逐条位置见报告 §3 |
| 8 | 发布渠道仍是占位 | `electron-builder.yml` 的 `publish` 指向 `example.invalid`,要分发前需改成自己的更新源并重新启用 `app-updater` |
| 9 | **"返回键关顶层弹层"没有自动验收覆盖** | MIUI 禁止 `adb shell input`(P.13),`android-acceptance.ps1` 的 18 步里没有任何一步能触发返回键。现有证据 = 7 个单元测试(变异验证有牙)+ 用户人工确认。**换 ROM / 换 Capacitor 版本后必须人工复验一次**,别把 18/18 当成覆盖了它 |
| 10 | APK 签名**缺 v3**(只有 v1+v2) | 实测 `v3/v3.1/v4=false`。对 `minSdk 23` 覆盖完整,但**没有签名密钥轮换能力**。若将来要启用 v3,在 `android/app/build.gradle` 的 `signingConfigs` 里开 `enableV3Signing true` 并重签 —— 注意已安装用户仍靠同一密钥,换密钥必须换 `applicationId` |
| 11 | `assets/public/stats.html` 占 **8.0 MB**(约 20%) | 构建统计页被打进了产物(它是上一版里 `mobile_safe_area` 字符串的唯一命中处)。不参与运行(入口不引用它),纯体积浪费。要清就在 `mobile:sync:android` 之后删掉它再 `cap sync`,或查是哪一步生成的 |
| 12 | release APK 同时带 4 种 ABI(`arm64-v8a/armeabi-v7a/x86/x86_64`) | `aapt2 dump badging` 的 `native-code` 实测。含模拟器 ABI,体积有优化空间。非缺陷,分发给真机用户时可考虑只留前两种 |
| 13 | ~~`quitOnClose` 改动还没进安装包~~ **已打包(两端)** | 重新打包后 Windows 是 `CF17C7A9…` / 245,099,604 B(见 3.1),安卓 release 是 `DB67815F…` / 34,033,491 B(见 3.2)。这一条留着是为了记住一件事:**功能在 dev 里验过 ≠ 用户拿到的安装包里有它** —— 交付前对一下那两章的哈希与字节数 |
