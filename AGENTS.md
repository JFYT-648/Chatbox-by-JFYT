# 定制版 Chatbox —— Agent / 开发者须知

> 这份文档是给**下一个接手的人或 agent** 看的。请先通读「环境与工具链」和「已知陷阱」两节,再动手。

---

## 1. 这是什么

`chatboxai/chatbox` 的一个定制分支。

| 项 | 值 |
|---|---|
| 上游基线 | commit `0cf406cb`(release 1.23.3) |
| 定制提交 | `0cf406cb..HEAD`,8 个 |
| 相对上游改动量 | 94 个文件,+1003 / −4746 行 |
| 技术栈 | Electron 35 + React + TypeScript + Mantine + TanStack Router,TanStack 文件路由 |
| 包管理 | pnpm workspace(`.` / `packages/*` / `release/app`) |

**定制目标(按优先级):**

1. **修正 `注入默认元数据` 开关** —— 上游它是死代码,开关 ON/OFF 组装出的请求逐字节相同(上游 issue [#3929](https://github.com/chatboxai/chatbox/issues/3929))
   - **本地留档**:`..\issue-3929.md`(工作目录下,即 `chatbox-custom` 的同级)—— 已抓取的 issue 全文 + 本地处理记录,含实测证据、已修内容与未采纳项的理由。**做安卓端时先读它**,能省掉一轮重复调查
   - 重新抓取:`python .tools/tooling/fetch-issue.py <issue-url> <out.md> [附加说明.md]`
2. **移除官方云服务与全部升级面** —— 不联网到 chatboxai.app,不推销本版本不包含的服务
3. **给它独立的打包身份** —— 可与官方 Chatbox 共存,数据互不干扰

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

⚠️ **但父目录不由它决定**,见「已知陷阱 5.8」—— 必须同时设 `nsis.perMachine: true`,否则默认落到 `%LOCALAPPDATA%\Programs\`。

### `719d2bf5` 深链协议 / 发布者 / 数据目录

- **深链协议**:`chatbox://` → **`jfyt-chatbox://`**(dev 用 `jfyt-chatbox-dev://`)。统一定义在 `src/shared/deep-link.ts`,被 `main.ts`(注册 + 两处 argv 匹配)、`deeplinks.ts`、`mobile_platform.ts` 共用,避免改一半导致静默失效
  - ⚠️ **不要动 `SOUL_VIRTUAL_PATH = 'chatbox://SOUL.md'`** —— 那是 agent 文件工具的内部虚拟路径,不是 OS 协议
- **发布者**:`release/app/package.json` 的 `author.name` = `江风易天&DeepSeek`(NSIS 默认 Unicode + `-INPUTCHARSET UTF8`,中文与 `&` 均正常)
- **数据目录**:`release/app/package.json` 的 `productName` 决定打包版 userData

### `fb6fd9ce` 打包可用性

- 恢复 `custom_win_sign.js`(见「已知陷阱」)
- 抹平 `release/app/package-lock.json` 版本号

---

## 5. 已知陷阱

### 5.1 有 11 个测试失败 —— 那是**基线**,别去修

本机(Windows,缺 ripgrep)在**未改动的上游 commit** 上就有 11 项失败:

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

**判断自己是否引入回归的正确方法**:把失败集合与 `.tools/evidence/baseline-test-failures.log` 对比。基线用 `git stash` 在 `0cf406cb` 上复跑得到,已逐条确认一致。

### 5.2 `custom_win_sign.js` / `release-win.sh` 上游 main 分支缺失

`electron-builder.yml` 引用 `./custom_win_sign.js`,但该文件只存在于**悬空提交** `1629a9fc`(不属于任何分支)。`resolveFunction()` 在模块缺失时会**抛错终止构建**。

已从该提交恢复。缺失的还有 `release-win.sh`(`pnpm release:win` 用)和 `.erb/scripts/delete-source-maps-runner.js`(`pnpm build:web` 用)—— 都不影响 Windows 打包。

### 5.3 显示器 150% 缩放 → 应用渲染成窄屏布局

本机 `devicePixelRatio = 1.5`,窗口 1027 物理像素只等于 471 CSS 像素,低于 MUI 的 `sm` 断点,应用会走**移动端布局**(设置侧栏不显示)。

用 CDP 强制桌面视口来观察真实布局:

```powershell
& "$node22\node.exe" .tools\tooling\cdp-eval.mjs --file .tools\tooling\cdp-expressions\probe-desktop.js --viewport 1400x900
```

### 5.4 Electron 窗口可能启动即隐藏

`IsWindowVisible` / `WS_VISIBLE` 为 false 时窗口不可见(启动期竞争导致)。用 `.tools/tooling/list-windows.ps1` 检查。

### 5.5 三个 userData 目录,别搞混

| 场景 | 目录 | 来源 |
|---|---|---|
| dev | `%APPDATA%\xyz.chatboxapp.ce` | 根 `package.json` 的 `productName` |
| 打包版 | `%APPDATA%\jfyt.chatbox.app` | `release/app/package.json` 的 `productName` |
| 官方版 | `%APPDATA%\xyz.chatboxapp.app` | **用户真实数据,禁止访问** |

### 5.6 已修掉的死代码,别改回去

`model.injectDefaultMetadata`(声明在 `src/shared/models/abstract-ai-sdk.ts`,由 provider 定义从 `globalSettings` 赋值)**至今没有任何地方读取**。真正的门控在 `agent-harness.ts` 用 `globalSettings.injectDefaultMetadata` 直接判断。在 provider 层"补上读取"是错误做法。

### 5.7 `useChatboxAIModels` 曾是无条件联网点

它**不登录也会**在挂载时请求 chatboxai.app 拉模型清单。现已 `enabled: false` 并返回空目录。改动它时注意保持这个性质。

### 5.8 安装目录由**两部分**决定,只看 `productName` 会判断错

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

### 5.9 locale JSON 改写的安全做法

14 个语言文件按英文源串为 key。手动追加 key 前**先做字节级 round-trip 校验**(`json.dumps(data, indent=2, ensure_ascii=False) + "\n"` 必须能完整复现原文件),否则会重排 1400+ 条无关条目。只需补 `en` / `zh-Hans` / `zh-Hant`,其余回退到 `en`(`fallbackLng: 'en'`)。

### 5.10 URL 协议不由安装器注册 —— 卸载必须手动清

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

---

## 6. 验证方法与工具

`.tools/tooling/` 下的脚本都是可复用的,不依赖本次会话:

| 脚本 | 用途 |
|---|---|
| `cdp-eval.mjs` | 通过 Chrome DevTools 协议读写运行中的应用 DOM(可强制视口) |
| `cdp-expressions/*.js` | 现成的页面表达式(设置页导航、模型提供方列表、元数据说明展开等) |
| `capture-ui.mjs` | CDP 截图(输出到 `.tools/evidence/shots/`) |
| `ocr.ps1` | Windows 内置 OCR(中英),用于本模型无法读图的场合 |
| `capture-window.ps1` / `list-windows.ps1` | 枚举并抓取原生窗口,排查窗口可见性 |
| `read-asar-pkg.mjs` | 不解包直接读 asar 内的 `package.json` |
| `verify-identity.cjs` | **复现 electron-builder 自身的命名逻辑**,预测安装目录/exe 名/发布者/userData + 交叉校验卸载脚本里的协议名 |
| `find-in-binary.cjs` | 在二进制里查字符串(UTF-16LE / UTF-8),验证是否编译进安装包 |
| `snapshot-install.ps1` | **快照安装/卸载会碰到的所有位置**(目录、注册表、协议、快捷方式、userData),两次快照 diff 就是残留清单 |
| `fetch-issue.py` | 抓取 GitHub issue 页面并转成 Markdown(REST API 在本网络返回 403,故走页面内嵌 JSON);第三个参数可附加一段本地说明 |
| `install.ps1` | 一键装依赖(含工具链与镜像) |

### 验证安装/卸载残留的正确方法

```powershell
$ps = "C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe"
& $ps -File .tools\tooling\snapshot-install.ps1 -Out .tools\evidence\before.txt
# 安装 → 启动一次（协议注册发生在运行时）→ 卸载
& $ps -File .tools\tooling\snapshot-install.ps1 -Out .tools\evidence\after.txt
Compare-Object (Get-Content .tools\evidence\before.txt) (Get-Content .tools\evidence\after.txt)
```

静默安装/卸载:`Setup.exe /S`、`Uninstall <name>.exe /allusers /S`(需已提权的 shell,否则弹 UAC)。

**改打包身份后请务必跑一遍** `verify-identity.cjs`。

---

## 7. 隐私与协作约定

1. **禁止读取 `%APPDATA%\xyz.chatboxapp.app`** —— 那是用户安装的正式版数据,内含其「已归档对话」与「我创建和添加的搭档」,用户明确要求不要访问
2. **禁止读取 `C:\Users\Administrator\Desktop\work\截图\`** 之外无关的个人目录
3. **删除非本次工作的文件前必须先征求用户同意**(用户担心存储空间)
4. 调试请用 dev 或打包版自己的 userData 目录,不要碰正式版
5. 用户使用中文,交流与文档用中文

---

## 8. 当前产物

`artifacts/`(已 gitignore,不会进版本库):

| 文件 | 说明 |
|---|---|
| `Chatbox_by_JFYT-1.23.3-Setup.exe` | 安装包,**同时含 x64 与 arm64**,233.7 MB |
| `...Setup.exe.blockmap` | 增量更新用 |
| `alpha.yml` | electron-builder 更新元数据 |

SHA256:`8C9D541EEB2E283160D04D91F743FB5559E70E0E93CEA120C0F0E9C26A61C564`

免安装版(x64)在 `release/build/win-unpacked/`;arm64 免安装版已删(安装包里仍含 arm64)。

### 完整安装/卸载实测结果(已跑通,不是静态推断)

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

## 9. 待办

| # | 事项 | 说明 |
|---|---|---|
| 1 | 窗口标题与图标仍是官方的 | `src/renderer/index.html` 的 `<title>Chatbox</title>`、启动闪屏 logo、`assets/icon.*`。用户明确表示**暂不换图标** |
| 2 | 安装包**未签名** | 需设 `SM_API_KEY` + `SM_KEYPAIR_NAME`(SSL.com eSigner);钩子 `custom_win_sign.js` 已就位。未签名时 Windows SmartScreen 会拦截提示 |
| 3 | 发布渠道仍是占位 | `electron-builder.yml` 的 `publish` 指向 `example.invalid`,要分发前需改成自己的更新源并重新启用 `app-updater` |
