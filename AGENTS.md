# 定制版 Chatbox —— Agent / 开发者须知

> 这份文档是给**下一个接手的人或 agent** 看的。请先通读「环境与工具链」(第 2 章)与「已知陷阱」(第 6 章),再动手。
> 仓库现在有**两个**定制端:Windows/Electron(第 4 章)与**安卓/Capacitor(第 5 章)**。两端的坑完全不同,别把一端的结论套到另一端。

**先选对分支** —— 三个分支,各有用途:

| 分支 | 指向 | 什么时候用它 |
|---|---|---|
| `main` | 全量(Windows + 安卓),也是默认检出的那个 | 正常开发都在这上面。当前工作区就是 `main` |
| `android` | 与 `main` 同时刻的全量快照 | 要一个只跟安卓有关的稳定参照点时 |
| `windows` | **不含 `android/` 目录**,只剩 Electron 端(见第 8 章) | 只做 Windows 端时用它,克隆/打包都更轻 |

```powershell
$git = 'C:\Program Files\Git\cmd\git.exe'; $repo = 'C:\Users\Administrator\Desktop\work\chatbox-custom'
& $git -C $repo branch -vv        # 看三个分支各指向哪
```

> ⚠️ `windows` 分支上**没有** `android/` 目录,所以在那上面跑 `pnpm mobile:sync:android` 会失败 —— 这是预期行为,不是坏了。切回去用 `git checkout main`。

---

## 0. 这份文档怎么用

本须知分两份,按"你什么时候需要它"切开,这样**上篇永远能一次读完**:

| 文档 | 内容 | 什么时候读 |
|---|---|---|
| **本文(上篇)** | 这是什么(1)、环境与工具链(2)、命令速查(3)、两端改了什么(4–5)、**陷阱索引**(6)、隐私与协作约定(7)、产物速记(8) | **先读这篇**,建立全局认识 |
| [`AGENTS(下).md`](AGENTS(%E4%B8%8B).md) | **已知陷阱 26 条**(`P.1` – `P.26`)、验证方法与工具、产物明细、待办 | 动手前、踩坑时、要证据时 |

> 📌 **踩坑之前先查「下」篇。** 那 26 条每一条都有根因与实测数据,几乎都不是"注意一下"级别的提醒 —— 其中好几条属于"页面上看起来完全正常,只是某处静默失效"(见 6.1 的三条摘要)。

---

## 1. 这是什么

`chatboxai/chatbox` 的一个定制分支,已产出 Windows 安装包与安卓 APK。

| 项 | 值 |
|---|---|
| 上游基线 | commit `0cf406cb`(release 1.23.3) |
| 定制提交 | `0cf406cb..HEAD`,**以实测为准**(见下方命令,本文不写死) |
| 相对上游改动量 | 同上,以实测为准 |
| 技术栈 | Electron 35 + React + TypeScript + Mantine + TanStack Router,TanStack 文件路由;移动端用 Capacitor 7(同一套 renderer 产物) |
| 包管理 | pnpm workspace(`.` / `packages/*` / `release/app`) |

数字用这两条命令复核(逐字节可复现):

```powershell
$git = 'C:\Program Files\Git\cmd\git.exe'
$repo = 'C:\Users\Administrator\Desktop\work\chatbox-custom'
& $git -C $repo rev-list --count 0cf406cb..HEAD      # 提交数
& $git -C $repo diff --shortstat 0cf406cb..HEAD      # 文件数与增删行数
```

> ⚠️ **这两个数字本文故意不写死,不要把它们"补"回表格里。**
> 这是**自指**:每一次提交这份文档本身,都会让"文档里写的提交数"与"真实提交数"差 1。所以任何写死的值**从写下的那一刻就是错的**。
> 历史上这里写过 `18`(停在 `107fd0f0` 那一刻),后来一直没人更新,一度与真实值差了 8;**修的时候如果又写死一个新数字,只是重演同一个问题。**
> 想知道真实值:**跑上面那两条命令**。下面这张按区间统计的表同理,它只用来**看结构**(哪一段在做什么),不用来核对总数。

**两个阶段要分开看**,因为安卓阶段是从上面的分界点才开始的:

| 阶段 | 提交区间 | 提交数 | 改动量 |
|---|---|---|---|
| Windows/Electron(含安卓平台工程与深链解析修复) | `0cf406cb..3385df89` | 11 | 152 个文件,+3041 / −4750 |
| 安卓专项(头像、Setup guide、sourcemap、解析器崩溃、深链修复后的收尾、release 签名) | `3385df89..c27042c6` | 6 | 15 个文件,+369 / −100 |
| 安卓三修 + 文档(安全区/键盘/返回键、产物验收、本次这份文档的拆分) | `c27042c6..ef441b72` | 9 | 见下方命令 |
| Windows 端 `quitOnClose` 关闭按钮行为 + 文档(见 4 章的 `51d1cf38`) | `ef441b72..74704833` | 2 | 21 个文件,+317 / −11 |
| Windows 端「完整提示词」预览(见 4 章的 `8437a7a9`)+ 文档 | `74704833..8437a7a9` | 1 | 19 个文件,+909 / −33 |

> ⚠️ **区间终点不要写 `HEAD`。** 上面几行钉的是具体提交,所以它们是**历史陈述**、永远成立;写成 `HEAD` 的话,你每加一个提交,这些行描述的就不再是它们原本说的那段了(这张表第一次出现时就踩过:安卓那行一度把本轮的 Windows 提交也算进去了)。要加新阶段就**追加一行**,不要回头改上面的数。

安卓那两行几乎只动文档,**不改代码逻辑**;各行的改动量按区间独立统计、彼此之间有文件重叠(例如 `AGENTS.md` 在多个阶段各改过一次),**不能直接相加**。

**`3385df89` 是安卓阶段的第一条实质提交**(`fix: route deep links by parsing host and path instead of URL.hostname`),`android/` 工程本身在 `e7604e38` 加入。要单独看安卓改了什么:

```powershell
& $git -C $repo log --oneline 3385df89..ef441b72
```

**定制目标(按优先级):**

1. **修正 `注入默认元数据` 开关** —— 上游它是死代码,开关 ON/OFF 组装出的请求逐字节相同(上游 issue [#3929](https://github.com/chatboxai/chatbox/issues/3929))
   - **本地留档**:`..\issue-3929.md`(工作目录下,即 `chatbox-custom` 的同级)—— 已抓取的 issue 全文 + 本地处理记录,含实测证据、已修内容与未采纳项的理由。**做安卓端时先读它**,能省掉一轮重复调查
   - 重新抓取:`python .tools/tooling/fetch-issue.py <issue-url> <out.md> [附加说明.md]`
2. **移除官方云服务与全部升级面** —— 不联网到 chatboxai.app,不推销本版本不包含的服务
3. **给它独立的打包身份** —— 桌面 `appId` 与安卓 `applicationId` 同为 `jfyt.chatbox.app`,两端都可与官方 Chatbox 共存,数据互不干扰

---

## 2. 环境与工具链(有坑,先看这里)

### 2.1 Node 必须是 22,系统装的是 24

`.npmrc` 里 `engine-strict=true`,而 `package.json` 要求 `node >=22.13.0 <23.0.0`。系统 Node 是 **v24**,直接跑 pnpm 会**报错退出**。

仓库内已有便携版 Node 22,**用它,不要用系统的**:

```powershell
$repo   = 'C:\Users\Administrator\Desktop\work\chatbox-custom'
$node22 = "$repo\.tools\node22"
$env:PATH = "$node22;" + $env:PATH
Set-Location $repo
& "$node22\pnpm.cmd" --version     # 10.33.0,由 corepack 按 packageManager 字段提供
```

### 2.2 git 不在默认 PATH

`git` 由 winget 安装到 `C:\Program Files\Git\cmd\git.exe`。新开的 shell 若找不到 `git`,用全路径。

### 2.3 GitHub Release 下载会超时 —— 必须用镜像

`github.com` 网页/API 可访问,但**Release 资源下载会连接超时**。装依赖与打包都需要镜像:

```powershell
$env:ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/'
$env:ELECTRON_BUILDER_BINARIES_MIRROR = 'https://npmmirror.com/mirrors/electron-builder-binaries/'
```

不设这两个变量,`pnpm package` 会在下载 `electron-v35.7.5-win32-x64.zip` 时失败。

### 2.4 一键装依赖

`.tools/tooling/install.ps1` 已封装好工具链与镜像设置,可直接跑。

### 2.5 安卓工具链在 D 盘,不在仓库里

安卓 SDK / JDK / Gradle 缓存都装在 **`D:\work2`**(C 盘空间紧张)。**每个新开的 shell 都要先设环境变量**,否则 Gradle 会去 C 盘找不存在的目录并联网重下(见 5.4)。

| 项 | 路径 | 说明 |
|---|---|---|
| Android SDK | `D:\work2\android-sdk` | platform-tools 37.0.1 / `platforms;android-35` / `build-tools;35.0.0` / `cmdline-tools;12.0`(校验脚本固定用 12.0 而非 latest,见下) |
| JDK(跑 Gradle 用) | `D:\work2\jdk-21.0.2` | **必须 21**,不是 `C:\Program Files\Java\jdk-17` |
| `GRADLE_USER_HOME` | `D:\work2\gradle-home` | 预热后约 1.6 GB,含腾讯镜像补进去的 Gradle 8.11.1 发行包 |
| 环境脚本 | `D:\work2\android-env.ps1` | dot-source 即用;另有 `D:\work2\verify-android-toolchain.ps1`(exit 0 = 工具链就绪) |
| 真机 | Redmi `24069RA21C`(peridot)/ Android 15 / arm64-v8a / WebView `131.0.6778.260` | 模拟器 AVD `jfyt-test`(Pixel 6 / API 35 / x86_64)走 WHPX,两条路都可用 |

**已知小坑**:`cmdline-tools;latest` 的 `sdkmanager` 是个转发 shim,会以 `0xC0000409` 结束(输出正确但退出码非 0),会误判 CI —— 所以校验脚本固定用 `cmdline-tools\12.0`。

---

## 3. 命令速查

```powershell
# 前置（每次新开 shell 都要）
$repo   = 'C:\Users\Administrator\Desktop\work\chatbox-custom'
$node22 = "$repo\.tools\node22"
$env:PATH = "$node22;" + $env:PATH
Set-Location $repo

& "$node22\pnpm.cmd" install --frozen-lockfile   # 装依赖（已装过则跳过）
& "$node22\pnpm.cmd" run check                   # 生成路由 + tsc --noEmit（最常跑）
& "$node22\pnpm.cmd" exec biome check <files>    # lint（仓库用 Biome，不是 ESLint）
& "$node22\pnpm.cmd" exec vitest run <files>     # 跑测试（全量约 70s）
& "$node22\pnpm.cmd" dev                         # 启动 dev（Electron 窗口）

# 打包（记得先设镜像环境变量，见 2.3）
& "$node22\pnpm.cmd" run package
```

> `pnpm package` = `clean.js && build && electron-builder build --publish never`。
> 产物先落在 `release/build/`,**该目录每次打包都会被清空** —— 最终安装包已另存到 `artifacts/`。

**安卓相关命令见 5.4**(环境变量更多,单独列)。

---

## 4. 定制内容索引

### `b09f12f5` 修正元数据注入 + 移除 Chatbox AI 界面

- **核心修复**:`src/renderer/packages/model-calls/message-utils.ts` 的 `buildModelSystemPrompt` 新增 `includeDefaultMetadata` 选项;`false` 时原样返回调用方指令,外壳文本、`## Runtime`、`<system-reminder>` 说明句全部不注入
- `src/renderer/stores/session/agent-harness.ts` —— **三条注入路径统一受开关控制**:chat 模式 system prompt、agent 模式 runtime 块、时间间隔的 `<system-reminder>` 提醒
- `src/shared/utils/system-reminder.ts` —— 说明句删掉 `Treat their contents as authoritative; do not quote or acknowledge them.`(载荷自我声明权威 + 要求模型对用户隐瞒上下文)
- `src/renderer/routes/settings/chat.tsx` —— 开关旁新增可折叠说明,列出**具体注入的 4 项**及关闭后的效果
- **移除的界面**:设置页 `/settings/chatbox-ai`、导航项、模型提供方入口、`/settings/provider/chatbox-ai` 路由、首启跳转、整个 `routes/guide`(15 文件,它调用官方云 `/v1/guide/chat`)、文档解析器的 Chatbox AI 选项
- **统一开关**:`src/shared/providers/disabled-providers.ts` 的 `isProviderDisabled()` —— 重新启用只需改这一个数组

### `c3c872a4` 断网与清理升级面

| 切断项 | 位置 |
|---|---|
| 遥测(GA + Plausible 脚本加载器) | `src/renderer/index.html`(`allowReportingAndTracking` 默认改为 `false`) |
| 遥测(主进程 GA 上报) | `src/main/main.ts` 的 `analysticTrackingEvent` 补上开关检查 |
| 自动更新 | `src/main/app-updater.ts` 的 `tryUpdate()` 直接返回 |
| 内置技能远端同步 | `src/main/skills/builtin-sync.ts`,默认关,可用 `CHATBOX_ALLOW_REMOTE_SKILL_SYNC=1` 打开 |
| 远程配置 | `src/renderer/routes/__root.tsx` 改用本地默认值 |
| 发布渠道 | `electron-builder.yml` 的 `publish` 从官方 R2 桶改为占位 |

**升级面清理**:通用错误卡、配额卡、工具不可用卡、联网搜索横幅与设置页、知识库文档列表与重试弹窗、图片生成错误提示、附件错误文案、桌面下载提醒、文件解析错误弹窗 —— 购买/试用/登录 CTA 全部移除,本地设置入口保留。

**`chatbox-product-info` 技能**:保留了技能名(设置里默认启用,且 `tools-builder.ts:576` 用它作为注册 `chatbox_cli` 工具的开关),只删掉官方云那一半(指向 chatboxai.app 的文档与定价内容)。

### `7e2a71f4` 打包身份

| 项 | 值 |
|---|---|
| `appId` | `jfyt.chatbox.app` |
| `productName` | `Chatbox_by_JFYT` |
| 安装目录 | `C:\Program Files\Chatbox_by_JFYT` |
| 可执行文件 | `Chatbox_by_JFYT.exe` |
| 安装包 | `Chatbox_by_JFYT-1.23.3-Setup.exe` |

`appId` 经 `UUID.v5()` 决定 NSIS 安装器 GUID —— 换了之后 Windows 视为独立产品,**可与官方版共存**。

**`appId` 字符规则**(`app-builder-lib/out/appInfo.js`):只保留 `A-Za-z0-9.-`,空格转 `-`,**其他字符静默删除**。别用下划线。

**`productName` 决定安装目录的「名字」** —— electron-builder 的白名单是 `/^[-_+0-9a-zA-Z .]+$/`(含下划线),所以 `Chatbox_by_JFYT` 原样生效。

⚠️ **但父目录不由它决定**,见「下」篇 P.8—— 必须同时设 `nsis.perMachine: true`,否则默认落到 `%LOCALAPPDATA%\Programs\`。

### `719d2bf5` 深链协议 / 发布者 / 数据目录

- **深链协议**:`chatbox://` → **`jfyt-chatbox://`**(dev 用 `jfyt-chatbox-dev://`)。统一定义在 `src/shared/deep-link.ts`,被 `main.ts`(注册 + 两处 argv 匹配)、`deeplinks.ts`、`mobile_platform.ts` 共用,避免改一半导致静默失效
  - ⚠️ **不要动 `SOUL_VIRTUAL_PATH = 'chatbox://SOUL.md'`** —— 那是 agent 文件工具的内部虚拟路径,不是 OS 协议
- **发布者**:`release/app/package.json` 的 `author.name` = `江风易天&DeepSeek`(NSIS 默认 Unicode + `-INPUTCHARSET UTF8`,中文与 `&` 均正常)
- **数据目录**:`release/app/package.json` 的 `productName` 决定打包版 userData

### `fb6fd9ce` 打包可用性

- 恢复 `custom_win_sign.js`(见「下」篇 P.2)
- 抹平 `release/app/package-lock.json` 版本号

### `51d1cf38` 关闭按钮行为(新增 `quitOnClose` 开关)

**症状**:点窗口右上角的叉号,应用不退出,而是"转至托盘继续运行"。

**根因是两处叠加,而且都不是 bug、是上游的默认设计**:

1. `main.ts` 的 `window-all-closed` 是**空实现**(`app.quit()` 那行被注释掉了)→ 窗口全关也不退出
2. 托盘图标一直存在(`ensureTray()` 在 `whenReady` 里无条件调用)→ 于是进程活着,点叉号只是"窗口没了"

所以窗口其实是**真的被销毁了**(`closed` → `mainWindow = null`),只是进程不退;托盘双击能重建窗口。查这一条时别被"窗口还在"的说法带偏 —— 先确认是 `hide()` 还是 `close()`。

**改法**:新增设置项 `quitOnClose`,默认 **`true`** = 点叉号退出应用;设为 `false` 就是上游行为(只关窗口、留在托盘)。

| 位置 | 作用 |
|---|---|
| `packages/chatbox-core/.../settings-schema.ts` | `quitOnClose: z.boolean().default(true)` |
| `packages/chatbox-core/.../settings-defaults.ts` | `createDefaultSettings()` 里的显式默认值 |
| `src/main/window-close-behavior.ts` | **新增**:主进程兜底默认值 + 判定逻辑(不 import electron/store,所以可单测) |
| `src/main/main.ts` | `close` 事件里补上"要不要退"的决定 + `ensureQuitOnClose` IPC + `isQuitting` 标志 |
| `src/renderer/adapters/RendererSettingsEffects.ts` | 开关变化 → 推给主进程(照 `autoLaunch` 那套) |
| `src/renderer/routes/settings/general.tsx` | 桌面端的「关闭窗口时退出应用」开关 |

**三条必须一起记住的连线**:

- **默认值有三处**(schema / `createDefaultSettings` / 主进程兜底)。主进程读的是 electron-store 里的**原始 JSON**,老配置没有这个键 → 拿到 `undefined` → 只能靠兜底。**任何一处漂移都不会报错**,只会让设置页显示的状态与实际行为不一致。`src/main/window-close-behavior.test.ts` 断言这三处一致。
- **不能只读持久化值**:`StoreStorage.setItem` 有 **500ms 防抖**,用户刚拨完开关就点叉号时落盘值还是旧的。所以主进程**优先用渲染层推来的即时值**(`WindowCloseBehavior.pushed`),持久化值只作首次兜底。
- **`isQuitting` 标志**:退出流程会再关一次窗口,没有它就会在 `close` 里重入 `app.quit()`。

**平台范围**:桌面端。安卓端**不受影响**(设置项在移动端不渲染,`mobile_platform.ensureQuitOnClose` 是空实现)。对 **Alt+F4** 同样生效 —— 它与叉号走同一条 `close` 路径。

**验收判据(dev 实测,截图 `.tools/evidence/shots/quitonclose-switch.png`)**:

| 用例 | 操作 | 判据 |
|---|---|---|
| 开关 ON | CDP 点 `WindowControls` 里**真实的 `×`** | `Get-Process electron` 归零 + CDP 端口关闭(实测 5 进程 0.7 s 内全退) |
| 开关 OFF | UI 拨到 OFF → 点 `×` | **窗口真的销毁**(CDP page target 1→0)但**进程存活**(5→3) |

两条日志互为对照,判据"有牙":`window: close requested - quitting the app (quitOnClose is on)` / `ensureQuitOnClose: close button hides to tray`。

### `8437a7a9` 提示词预览(「完整提示词」面板)

**要解决的问题**:用户想知道"我这一轮到底给模型发了什么" —— 尤其是 system 里被注入了哪些东西(搭档提示词、Soul、记忆、工具指令、运行时元数据)。只看搭档设置里那段 persona 是看不到全貌的。

**两处入口、两种数据源(这是全部设计的关键)**:

| 入口 | 数据源 | 复制 |
|---|---|---|
| 会话里(桌面工具栏按钮 / 移动端「对话设置」菜单项) | `promptPreviewStore` 里**最近一次真实生成时记录下来的那一份** | ✅ 复制的是纯 system 字节 |
| 「我的搭档」详情弹窗 | 按当前设置**预演**(复用同一批纯函数,但没有会话上下文) | ❌ 预演含占位文本,复制出去会冒充真实提示词 |

**核心约定:段数组是单一实现。** `src/shared/prompt-segments.ts` 定义 `PromptSegment`;所有组装函数一律改成「构造段 → `joinPromptSegments(...)`」,原函数就变成 `join(段)`。不变量:

```
joinPromptSegments(segments) === 真正发出去的字节
```

agent 模式下它等于 `systemPrompt`;chat 模式下等于**注入后那条 system 消息的完整文本**(含搭档提示词)。**绝不要为了预览另拼一份近似文本** —— 那正是"两处逻辑迟早分叉、而且分叉不报错"的老问题。

| 位置 | 作用 |
|---|---|
| `src/shared/prompt-segments.ts` | **新增**:段类型、`joinPromptSegments`、`mergeAdjacentPromptSegments` |
| `src/shared/agent-persona/prompt.ts` | `buildSoulSegments` / `buildAgentPersonaSegments`;搭档 overlay 单独成段 |
| `src/renderer/packages/model-calls/message-utils.ts` | `buildModelSystemPromptSegments` / `withSessionSystemMessageSegments` |
| `src/renderer/stores/session/agent-harness.ts` | 组装时产出 `systemPromptSegments` + `timeReminderSegments` 并返回 |
| `src/renderer/adapters/CurrentGenerationService.ts` | 在**唯一的生产入口**把段记进 store |
| `src/renderer/stores/promptPreviewStore.ts` | 内存 store(按会话 id),带一行诊断日志 |
| `src/renderer/modals/PromptPreview.tsx` + `src/renderer/components/prompt-preview/` | 预览弹窗与两个入口的打开逻辑 |

**四个必须知道的坑**:

1. **`sessionId="new"`**:新对话页的 InputBox 拿的是草稿态 id(`routes/index.tsx` 里写死的 `"new"`),而记录用的是持久化后的真实 id —— 所以**发送后要等生成准备跑完**按钮才变亮。实测可能几秒,别用"等 6 秒还没亮"下结论(见「下」篇 P.26)。灰态 tooltip 已写明原因。
2. **记录只在本次运行内**(内存 store):重启后要再发一条消息才有新记录,弹窗底部写明了。
3. **搭档页做不到逐字节**:那里没有模型实例、没有会话冻结快照、没有那一轮的工具集,所以工具指令段是**占位说明**,并且**不提供复制**。文案上它是"预演"而不是"完整提示词"。
4. **`agentMode` 是会话级字段**(在 `SessionSettings` 里,全局 `Settings` 里**没有**)—— 新会话默认等价于 `off`,所以搭档页按 chat 模式预演;agent 模式下落点不同(搭档提示词进 Soul overlay),脚注里说明了。

**验收判据**:

| 检查 | 判据 |
|---|---|
| 组装字节没变 | 改动前后各跑一次 `.tools/tooling/dump-prompt-assembly.ts`,桌面/移动两种标志**各 1223 行对照、0 差异**(只差 dump 自己的运行时刻) |
| 段与真实字节一致 | `src/renderer/packages/model-calls/prompt-segments.test.ts`,判据用 `injectModelSystemPrompt` 的**真实输出**,不是手算的期望串 |
| 端到端三条路径 | 新对话页发送(记录 key = 新会话 id)/ 会话内点开(显示模型、模式、工具数 + 真实工具指令)/ 搭档页预演(占位段 + 无复制按钮)。截图 `.tools/evidence/shots/pp-*.png` |

### 安卓阶段(`e7604e38` → `ef441b72`)改动一览

| 提交 | 改了什么 |
|---|---|
| `e7604e38` | 新增 `android/` 平台工程 + `capacitor.config.ts`;`DocumentSaverPlugin.java` 与 `MainActivity` 的 `registerPlugin` 一并加入 |
| `97a425cb` | 文档解析器在**每个**平台默认 `local`(`settings-defaults.ts` 不再按 `isDesktopLike` 分支;迁移里旧的 `none` → `local`,原来是 → `chatbox-ai`) |
| `9630fb3a` | **修掉全平台崩溃**:`ALL_PARSER_OPTIONS` 抽出到 `src/renderer/components/settings/documentParserOptions.ts` 并加空列表守卫,新增 10 个回归测试 |
| `3385df89` | 深链改用 `parseDeepLinkTarget()` 手写解析,不再依赖 `URL.hostname`(见「下」篇 P.11);新增 `deep-link.test.ts` 7 个用例 |
| `672e3a7e` | `delete-source-maps.js` 改递归遍历,真正删掉 389 个 sourcemap(见「下」篇 P.17) |
| `a29e22ec` | 断掉日志审计漏掉的 3 个 `chatboxai.app` 调用:`useVersion.checkNeedUpdate` / `RemoteDialogWindow` 的 `dialog_config` / `useCopilots.listCopilotsByCursor`(均在数据层早返回,调用点与 UI 保留) |
| `64e3a51a` | 预置搭档头像去掉 `static.chatboxai.app`(7 处 `picUrl`,走 `Avatar.tsx` 的本地 fallback);提供方设置页的 Setup guide 去链接留文字 |
| `c27042c6` | release 改用本仓库自己的密钥签名(`android/app/build.gradle` 条件式读 `keystore.properties`;`android/.gitignore` 放开 `*.jks` / `*.keystore` / `keystore.properties`,见 5.3) |
| `107fd0f0` | 把安卓端的结论写成第 5 章 + 6.11–6.20 + 7.2 + 9.2/9.3(纯文档) |
| `8724c2e2` | 把 release 密钥放进仓库内 `android/keys/`,由该目录的**默认拒绝** `.gitignore` 保护(见 5.3) |
| `d0781100` | **修两个安卓缺陷**:① 安全区模块被 `CHATBOX_BUILD_PLATFORM === 'ios'` 门控整块 tree-shake,四个 CSS 变量从未被填;② 键盘覆盖底部弹窗(根因是 Android 15 的 edge-to-edge,不是 `windowSoftInputMode`)。见「下」篇 P.22 / P.23 |
| `4f5d49dd` | **修第三个安卓缺陷**:手势返回被原生历史回退吃掉,顶层弹层不关。新增 `android_back_button.ts` + 7 个单测,`AdaptiveModal`(107 处调用)统一挂拦截器。见「下」篇 P.24 |
| `738758e1` | 把 `AGENTS.md` 拆成上篇(本文)+ **`AGENTS(下).md`**;24 条陷阱编号 `6.n` → `P.n`,并新写 `P.22`–`P.24` |

---

## 5. 安卓端(Windows/Electron 之外的第二端)

> 完整报告与全部原始证据在 `.tools/evidence/android-round2-changes-and-verification.md`(§10 产物审计、§11 APK 字符串扫描、§13 设备端验收、§15 第四批改动)。
> 本章只写「接手须知」;要查细节去那份报告,**不要在这里重复**。

### 5.1 为什么仓库里原本没有 `android/`

上游把原生工程**移出仓库**了:`android/` 与 `ios/` 一直提交到 **`v1.15.4`**(`git log --oneline --all -- android` 里可见 `b352ab20 v1.15.4`),之后被删掉,基线 `0cf406cb` 的工作树里**没有 `android/` 目录**(`git ls-tree 0cf406cb --name-only` 可证)。上游的发布流程改成在 CI 里用 `npx cap add android` 现场生成。

所以本仓库的做法是**生成后提交进来**:`npx cap add android` 生成平台工程,`capacitor.config.ts` 承载原先散在平台工程里的设置,`.gitignore`(Capacitor 自带)排除 `build/`、`.gradle/`、`app/src/main/assets/public`、`capacitor.build.gradle`、`capacitor.plugins.json` 等生成物 —— 因此把平台工程纳入版本控制是安全的,也与上游 `v1.15.4` 时代把原生工程提交进仓库的做法一致。

**可提交的文件共 54 个**(`git ls-files android | Measure-Object`),其中真正被定制的是:

| 文件 | 定制内容 |
|---|---|
| `android/app/src/main/AndroidManifest.xml` | 深链 intent-filter(见 5.2) |
| `android/app/src/main/java/jfyt/chatbox/app/DocumentSaverPlugin.java` | 补回上游丢失的原生插件(见「下」篇 P.15) |
| `android/app/src/main/java/jfyt/chatbox/app/MainActivity.java` | 手动 `registerPlugin(DocumentSaverPlugin.class)`(见「下」篇 P.12) |
| `android/app/build.gradle` | `applicationId` / `namespace` / `versionCode 1023003` + 条件式 release 签名(见 5.3) |
| `android/app/src/main/res/values/strings.xml` | `app_name` = `Chatbox by JFYT` |
| `android/variables.gradle` | compileSdk/targetSdk 35、minSdk 23 |
| `android/.gitignore` | 密钥文件规则(**默认拒绝 + 白名单**,见 5.3) |

### 5.2 打包身份

| 项 | 值 | 根因 / 说明 |
|---|---|---|
| `applicationId` / `namespace` | `jfyt.chatbox.app` | 与 Windows `electron-builder.yml` 的 `appId` **逐字节一致**;同时是合法 Java 包名。它决定设备上的安装身份与私有数据目录 `/data/data/<applicationId>/`,所以与官方版天然隔离 |
| `appName` | `Chatbox by JFYT` | launcher 显示名 |
| `versionName` / `versionCode` | `1.23.3` / `1023003` | 版本值取自 `release/app/package.json`(**权威版本在这里**,根 `package.json` 停在 `0.0.1`);`versionCode` 沿用上游 `1*1e6 + minor*1e3 + patch` 编码,必须是单调递增的 32 位整数 |
| `androidScheme` | **`'https'`,显式写死在 `capacitor.config.ts`** | 它决定 WebView 的 origin,origin 决定 localStorage/IndexedDB 归属。Capacitor 5→6 变过一次默认值并导致历史数据丢失,上游正是因此在配置里手写。本项目是全新身份、未在任何 origin 下发布过,所以取 Capacitor 7 默认的 `https`(而非上游的 `http`),保留安全上下文 |
| `cleartext` | `true` | 模型设置里要能填局域网地址(如 `http://192.168.1.x:11434` 的 Ollama);Android 9+ 默认禁明文 |
| 深链 scheme | `jfyt-chatbox` | 定义在 `src/shared/deep-link.ts` 的 `DEEP_LINK_SCHEME`,在 `AndroidManifest.xml` 里注册 `VIEW` + `DEFAULT` + `BROWSABLE` |
| release 签名 | `android/keystore.properties` → `android/keys/jfyt-chatbox-release.jks`(alias `jfyt-chatbox`,RSA 4096) | 密钥**在仓库目录内**但**不在版本库里**(`android/keys/.gitignore` 默认拒绝)。第二份独立副本:`D:\work2\keystore\`(见 5.3) |

**改协议名必须改两处,而且第二处不会自己报错**:`src/shared/deep-link.ts` 与 `android/app/src/main/AndroidManifest.xml`。Windows 侧有 `verify-identity.cjs` 交叉校验 `installer.nsh`,**安卓侧没有等价的守护** —— 漏改的表现是「应用被正确拉起,但路由被静默跳过」。`.tools/tooling/verify-android-identity.cjs` 里的深链检查能抓到这个(它要求 `VIEW`+`DEFAULT`+`BROWSABLE` 齐备,已做变异测试验证「有牙」),所以**改完就手动跑它**。

身份交叉校验(`verify-android-identity.cjs`)在最后修改后实测 **8/8 通过**:

```
OK  appId agrees with Windows          jfyt.chatbox.app
OK  appId is a valid Java package name
OK  strings.xml package_name / app_name
OK  build.gradle applicationId / namespace / version  jfyt.chatbox.app / 1.23.3 (1023003)
OK  deep-link scheme agrees with src/shared/deep-link.ts   jfyt-chatbox
```

### 5.3 release 签名(提交 `c27042c6`,2026-09-20)

`android/app/build.gradle` 会**条件式**读取 `android/keystore.properties`(`hasReleaseKeystore`):文件不存在时完全跳过签名配置,所以没有密钥的检出**仍能产出 unsigned release 而不报错**,构建可复现。

| 项 | 值 |
|---|---|
| keystore | `android/keys/jfyt-chatbox-release.jks`(**在仓库目录内,但不在版本库里**) |
| 凭据 | `android/keys/KEYSTORE-CREDENTIALS.txt`(store / key 两套密码) |
| 第二份独立副本 | `D:\work2\keystore\`(同一密钥,已实测字节一致) |
| 为什么能放在仓库里 | 该目录的 `.gitignore` 是**默认拒绝**(`*` + 只放行 `.gitignore` / `README.md`),所以里面新增任何文件都不会被提交 |
| alias | `jfyt-chatbox`,RSA 4096,有效期 10000 天 |
| DN | `CN=Chatbox by JFYT, OU=Android, O=JFYT, L=Unknown, ST=Unknown, C=CN` |
| keystore 文件 SHA256 | `99FF726FFAA14D4EC834960E91E0F6D62AB89E2C183452BABD2D02FFF1CCAA54` |

> ⚠️ **别把名字写进 `.gitignore` 来当防线。** 原先 `android/.gitignore` 只有 `*.jks` / `*.keystore` —— 它挡住了密钥,却**没挡 `KEYSTORE-CREDENTIALS.txt`**,而那个文件是明文密码。`git add android` 会连密码一起提交。现在两层都堵上了:目录级默认拒绝 + 文件名规则(含 `*password*.txt`)。凡是保护密钥,一律用"默认拒绝 + 白名单",而不是枚举要防的名字。

**`keystore.properties` 与 `*.jks` 都不在版本库里,也绝不要提交。** 值得单独说清为什么:release key 是这个 `applicationId` 的**永久身份** —— 丢了它,已安装的用户永远收不到更新(Android 拒绝用不同密钥签名的覆盖安装);泄露了它,任何人都能签出可覆盖安装的假更新。所以 `.jks` 与密码必须一起备份到**至少两个互相独立的地方**。

**改密钥路径后必须实测重签**,不能只看构建成功 —— `storeFile` 路径写错时 Gradle 会静默产出一个**未签名**的 release 包:

```powershell
# 1) 重建,2) 确认证书指纹没变,3) 与上一版交付包比字节
.\gradlew.bat assembleRelease --no-daemon --offline
& 'D:\work2\jdk-21.0.2\bin\keytool.exe' -printcert -jarfile app\build\outputs\apk\release\app-release.apk |
  Select-String 'SHA256'
```

2026-09-20 把 `storeFile` 从 `D:/work2/...` 改到 `../keys/...` 后实测:`BUILD SUCCESSFUL`,产物与改路径前**逐字节相同**(当时的 `D1CE354E…`),证书仍是 `F1:22:CC:56:…` —— 三个证据齐了才敢说"换路径没换密钥"。(那次的包后来被"修完 P.22–P.24"的新构建覆盖了,新包哈希见第 8 章;这条记录只用于证明**换密钥路径没有换密钥**。)

实测指纹(2026-09-20):release 包 `F1:22:CC:56:E9:35:7E:F2:C3:4D:1C:20:09:1A:29:00:90:0C:C4:97:EE:B0:AD:DD:2C:92:4A:F2:A1:89:57:4A`;debug 包 `4D:E7:24:13:61:08:87:83:6B:32:31:E0:E1:1F:0D:47:72:58:B4:6F:2B:BA:1E:38:16:DD:68:AE:68:CD:C1:F8`(两者不同 = release 用的确实是自己的密钥,不是 debug key)。

### 5.4 怎么构建安卓版

**每个新开的 shell 都要先设这些环境变量**(`D:\work2\android-env.ps1` 里已封装,但它把 `JAVA_HOME` 指向 JDK 17,需要覆盖):

```powershell
$repo='C:\Users\Administrator\Desktop\work\chatbox-custom'; $node22="$repo\.tools\node22"
$env:ANDROID_HOME='D:\work2\android-sdk'; $env:ANDROID_SDK_ROOT='D:\work2\android-sdk'
$env:JAVA_HOME='D:\work2\jdk-21.0.2'; $env:GRADLE_USER_HOME='D:\work2\gradle-home'
$env:PATH = "D:\work2\jdk-21.0.2\bin;$node22;" + $env:PATH
$env:GRADLE_OPTS='-Xmx4096m'
Set-Location $repo

# 1) 构建 renderer 产物并同步进 android/ 工程（这一步会跑 delete-sourcemaps + npx cap sync android）
& cmd /c "`"$node22\pnpm.cmd`" run mobile:sync:android"

# 2) 编译 APK
Set-Location "$repo\android"
.\gradlew.bat assembleDebug   --no-daemon --offline     # 依赖已全在缓存里，离线可编（实测 BUILD SUCCESSFUL in 16s）
.\gradlew.bat assembleRelease --no-daemon --offline     # 有 keystore.properties 时产出 app-release.apk（已签名）

# 3) 真机验收（退出码 0 = 全过；-Untrusted 跳过卸载等破坏性步骤）
& "C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe" `
  -File "$repo\.tools\tooling\android-acceptance.ps1" -Device 248311d1
```

顺序很重要:`mobile:sync:android` = `build:renderer && delete-sourcemaps && cap sync android`。**sourcemap 清理必须发生在 `cap sync` 之前** —— `cap sync` 会把 `release/app/dist/renderer` 整个拷进 `android/app/src/main/assets/public/`。历史上这两步的顺序错了,结果 389 个 `.map` 直接进 APK(见「下」篇 P.17)。

#### 三个必踩的坑(每个都有根因,不是"注意 X")

| # | 现象 | 根因 | 解法 |
|---|---|---|---|
| 1 | `gradlew` 卡在下载 Gradle 发行包然后 10 秒超时失败 | 不设 `GRADLE_USER_HOME` 时 Gradle 回落到 `C:\Users\Administrator\.gradle`(不存在),于是去 `services.gradle.org` 下 `gradle-8.11.1-all.zip` —— 而**官方源在这条网络上被限速到 39 KB/s**(实测 845 KB / 21.5 s),210 MB 要 1.5 小时。腾讯镜像 `mirrors.cloud.tencent.com/gradle/` 实测 **2301 KB/s**,快 59 倍 | `$env:GRADLE_USER_HOME='D:\work2\gradle-home'`(发行包已补进缓存),或先 `. D:\work2\android-env.ps1` |
| 2 | 编译报 **「无效的源发行版:21」**(`Invalid source release: 21`) | 所有 Capacitor 插件的 `android/build.gradle` 以及 `android/app/capacitor.build.gradle` 都写死 `sourceCompatibility/targetCompatibility = JavaVersion.VERSION_21`,而它们用的是 `compileOptions`、**没有声明 Java toolchain** —— 于是 AGP 用**跑 Gradle 的那个 JVM** 去编译它们。JDK 17 的 javac 不支持 `--release 21`。(只"发现"JDK 21 不够:那只会让 Kotlin toolchain 满足,`compileDebugJavaWithJavac` 仍失败) | 让 Gradle **自己跑在** JDK 21 上:`$env:JAVA_HOME='D:\work2\jdk-21.0.2'` 且把它加到 `PATH` 最前。AGP 8.7 的最低下限其实是 17,用 21 更宽裕 |
| 3 | release 打包报 `OutOfMemoryError: Java heap space` | `android/gradle.properties` 把 `org.gradle.jvmargs` 钉在 `-Xmx1536m`,而 release 要把 37 MB 的 web 产物(历史上是 93 MB)压实进 APK,`:app:compressReleaseAssets` 会撑爆 1536m | `$env:GRADLE_OPTS='-Xmx4096m'`(**环境变量优先于** `org.gradle.jvmargs`,所以不用改仓库里那个值) |

**其他相关事实**

- 代理:`HTTP_PROXY` / `HTTPS_PROXY` 为空,命令行工具默认不走代理;依赖已全缓存,`--offline` 够用
- `android/local.properties`(内容 `sdk.dir=D\:\\work2\\android-sdk`)是构建必需且已被 gitignore
- 仓库外的构建加速设施(都可 `Remove-Item` 撤销,不污染仓库):`D:\work2\gradle-home\init.gradle`(阿里云 Maven 镜像)、`D:\work2\gradle-home\gradle.properties`(`org.gradle.java.installations.paths=D:\work2\jdk-21.0.2`)
- 不要并行跑多个 Gradle 实例(本机 15.2 GB 内存),用 `--no-daemon`
- `android/app/src/main/assets/public/` 是 `cap sync` 的产物,已被 gitignore;实测当前 37.6 MB、**`.map` 文件 0 个**

---

## 6. 已知陷阱

**26 条已经搬到单独一份文档:[AGENTS(下).md](AGENTS(%E4%B8%8B).md) → `P.1` – `P.26`。**

下面是最容易被忽略的六条,先看这几条能省掉最多时间:

| 条目 | 一句话 |
|---|---|
| **P.1** | 本机有 **11 个测试失败是基线**,别去修。判断是否引入回归,要比对 `.tools/evidence/baseline-test-failures.log` |
| **P.13** | MIUI **禁止** `adb shell input`(点击/唤醒)与 `settings put`(写)。跑真机验收前**必须人工点亮并解锁屏幕** |
| **P.14** | 设备息屏时 `screencap` 返回**逐字节相同**的黑帧 —— 会让所有视觉检查"真空通过" |
| **P.19** | 验收脚本的**判据**比被测对象更容易出错:先怀疑脚本,再用对照实验定位 |
| **P.21** | 一条判据有两种坏法:**永远失败**(假失败)和**永远通过**(假通过,更危险) |
| **P.22–P.24** | 三条"静默失效"型缺陷:安全区变量从未被填、键盘不 resize 视口、返回键被原生历史回退吃掉 |

> 完整的 26 条全部在「下」篇;`P.1` – `P.24` 与历史版本的 `6.n` 一一对应,后加的 `P.25` / `P.26` 没有历史编号。

### 6.1 三条最贵的「静默失效」(P.22 – P.24 摘要)

这三条的共同点是:**页面上看起来完全正常,只是某处静默失效** —— 没有报错、没有崩溃、没有日志。所以它们最值得先读:

| 条目 | 症状 | 根因一句话 | 一句话判据 |
|---|---|---|---|
| **P.22** | 安卓端底部 Dock 与系统手势条重叠,但一切"正常" | `index.tsx` 里的安全区模块被 `CHATBOX_BUILD_PLATFORM === 'ios'` 门控,安卓构建里**整个模块被 tree-shake**,四个 CSS 变量从未被填 | 产物里必须有含 `getSafeAreaInsets` 的 chunk;运行时读 `--mobile-safe-area-inset-top` 非空 |
| **P.23** | 键盘弹出后底部弹窗被挡住一半 | Android 15 的 `targetSdk 35` 强制 edge-to-edge,IME 以**可消费的 inset** 到达,不是窗口 resize;`windowSoftInputMode=adjustResize` 进了 APK 也没用 | 键盘弹出前后读 `window.innerHeight`:**数字必须变**(实测 904 → 519) |
| **P.24** | 手势返回直接退出当前路由,顶层弹窗不关 | 只要注册了 Capacitor `backButton` 监听,原生的 `webView.goBack()` 就被禁用,且**没有优先级参数**、所有监听器都会被调用 | 顶层弹层打开时按返回:弹层关、路由不动 |

三条的完整根因、对照实验与实测数据在「下」篇 `P.22` / `P.23` / `P.24`。

> ⚠️ **别只靠读代码判断这三条。** 它们全部是"代码看起来对、产物或运行时是错的"类型 —— 前两条我都是先读代码得出"已修好"的结论、再用产物字符串与运行时测量推翻的。

---

## 7. 隐私与协作约定

1. **禁止读取 `%APPDATA%\xyz.chatboxapp.app`** —— 那是用户安装的正式版数据,内含其「已归档对话」与「我创建和添加的搭档」,用户明确要求不要访问
2. **禁止读取 `C:\Users\Administrator\Desktop\work\截图\`** 之外无关的个人目录
3. **删除非本次工作的文件前必须先征求用户同意**(用户担心存储空间)
4. 调试请用 dev 或打包版自己的 userData 目录,不要碰正式版
5. 用户使用中文,交流与文档用中文
6. **仓库外有三处重要资产不要误删**:`D:\work2\keystore\`(安卓发布密钥的**第二份**副本 + 凭据;权威副本在仓库内 `android/keys/`)、`D:\work2`(Android SDK / JDK 21 / Gradle 缓存)、`D:\work2\delivery\`(交付副本)。密钥的两份都要留 —— 理由见 5.3
7. **密钥就放在 `android/keys/` 里**,由该目录的默认拒绝 `.gitignore` 保护。提交前仍然要 `git status --porcelain` 目视确认一次(见「下」篇第 4 章待办 #2)

---

## 8. 当前产物

**完整明细(SHA256、签名指纹、逐项已实测清单)在 [AGENTS(下).md](AGENTS(%E4%B8%8B).md) → 第 3 章。**

速记:

| 端 | 产物 | 位置 |
|---|---|---|
| Windows | `Chatbox_by_JFYT-1.23.3-Setup.exe`(同时含 x64 与 arm64) | `artifacts/` |
| 安卓 | `Chatbox_by_JFYT-1.23.3-android-release-signed.apk`(已签名,发这个) | `artifacts/` |
| 安卓 | `Chatbox_by_JFYT-1.23.3-android-debug(不要分发).apk`(排查用) | `artifacts/` |

`artifacts/` 被 `.git/info/exclude` 排除,**不进版本库**;而 `release/build/` 每次打包都会被清空 —— 所以最终产物必须放在 `artifacts/`。
