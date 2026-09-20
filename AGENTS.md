# 定制版 Chatbox —— Agent / 开发者须知

> 这份文档是给**下一个接手的人或 agent** 看的。请先通读「环境与工具链」和「已知陷阱」两节,再动手。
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

## 1. 这是什么

`chatboxai/chatbox` 的一个定制分支,已产出 Windows 安装包与安卓 APK。

| 项 | 值 |
|---|---|
| 上游基线 | commit `0cf406cb`(release 1.23.3) |
| 定制提交 | `0cf406cb..HEAD`,**18 个**(Windows 阶段 11 个 + 安卓阶段 7 个,见下表) |
| 相对上游改动量 | **162 个文件,+3800 / −4837 行** |
| 技术栈 | Electron 35 + React + TypeScript + Mantine + TanStack Router,TanStack 文件路由;移动端用 Capacitor 7(同一套 renderer 产物) |
| 包管理 | pnpm workspace(`.` / `packages/*` / `release/app`) |

数字用这两条命令复核(逐字节可复现):

```powershell
$git = 'C:\Program Files\Git\cmd\git.exe'
$repo = 'C:\Users\Administrator\Desktop\work\chatbox-custom'
& $git -C $repo rev-list --count 0cf406cb..HEAD      # 18
& $git -C $repo diff --shortstat 0cf406cb..HEAD      # 162 files changed, 3800 insertions(+), 4837 deletions(-)
```

**两个阶段要分开看**,因为安卓阶段是从上面的分界点才开始的:

| 阶段 | 提交区间 | 提交数 | 改动量 |
|---|---|---|---|
| Windows/Electron(含安卓平台工程与深链解析修复) | `0cf406cb..3385df89` | 11 | 152 个文件,+3041 / −4750 |
| 安卓专项(头像、Setup guide、sourcemap、解析器崩溃、深链修复后的收尾、release 签名) | `3385df89..c27042c6` | 6 | 15 个文件,+369 / −100 |
| 文档(本次这份 `AGENTS.md` 的安卓章节) | `c27042c6..HEAD` | 1 | 1 个文件,+435 / −32 |

最后一行只动文档,**不改代码**;各行的改动量按区间独立统计、彼此之间有文件重叠(例如 `AGENTS.md` 在 Windows 阶段与文档阶段各改过一次),**不能直接相加**。

> ⚠️ **上表的「提交数」天生追不上自己**。每次只改这份文档的提交,都会让「第 1 章的提交数」与「真实提交数」差 1 —— 这是自指,不是笔误。所以:
>
> - **第 1 章那两个数字以实测为准,不要信本文写死的值**
> - 想知道真实值就**直接跑第 1 章那两条命令**,不要数本文的表格
> - 表格里给出的值只是**写这份文档时的快照**:`18` 是 `107fd0f0` 那一刻的数字;之后每多一条纯文档提交(包括你正在读的这个版本自己)就 +1

**`3385df89` 是安卓阶段的第一条实质提交**(`fix: route deep links by parsing host and path instead of URL.hostname`),`android/` 工程本身在 `e7604e38` 加入。要单独看安卓改了什么:

```powershell
& $git -C $repo log --oneline 3385df89..HEAD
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

⚠️ **但父目录不由它决定**,见「已知陷阱 6.8」—— 必须同时设 `nsis.perMachine: true`,否则默认落到 `%LOCALAPPDATA%\Programs\`。

### `719d2bf5` 深链协议 / 发布者 / 数据目录

- **深链协议**:`chatbox://` → **`jfyt-chatbox://`**(dev 用 `jfyt-chatbox-dev://`)。统一定义在 `src/shared/deep-link.ts`,被 `main.ts`(注册 + 两处 argv 匹配)、`deeplinks.ts`、`mobile_platform.ts` 共用,避免改一半导致静默失效
  - ⚠️ **不要动 `SOUL_VIRTUAL_PATH = 'chatbox://SOUL.md'`** —— 那是 agent 文件工具的内部虚拟路径,不是 OS 协议
- **发布者**:`release/app/package.json` 的 `author.name` = `江风易天&DeepSeek`(NSIS 默认 Unicode + `-INPUTCHARSET UTF8`,中文与 `&` 均正常)
- **数据目录**:`release/app/package.json` 的 `productName` 决定打包版 userData

### `fb6fd9ce` 打包可用性

- 恢复 `custom_win_sign.js`(见「已知陷阱」)
- 抹平 `release/app/package-lock.json` 版本号

### 安卓阶段(`e7604e38` → `HEAD`)改动一览

| 提交 | 改了什么 |
|---|---|
| `e7604e38` | 新增 `android/` 平台工程 + `capacitor.config.ts`;`DocumentSaverPlugin.java` 与 `MainActivity` 的 `registerPlugin` 一并加入 |
| `97a425cb` | 文档解析器在**每个**平台默认 `local`(`settings-defaults.ts` 不再按 `isDesktopLike` 分支;迁移里旧的 `none` → `local`,原来是 → `chatbox-ai`) |
| `9630fb3a` | **修掉全平台崩溃**:`ALL_PARSER_OPTIONS` 抽出到 `src/renderer/components/settings/documentParserOptions.ts` 并加空列表守卫,新增 10 个回归测试 |
| `3385df89` | 深链改用 `parseDeepLinkTarget()` 手写解析,不再依赖 `URL.hostname`(见 6.11);新增 `deep-link.test.ts` 7 个用例 |
| `672e3a7e` | `delete-source-maps.js` 改递归遍历,真正删掉 389 个 sourcemap(见 6.17) |
| `a29e22ec` | 断掉日志审计漏掉的 3 个 `chatboxai.app` 调用:`useVersion.checkNeedUpdate` / `RemoteDialogWindow` 的 `dialog_config` / `useCopilots.listCopilotsByCursor`(均在数据层早返回,调用点与 UI 保留) |
| `64e3a51a` | 预置搭档头像去掉 `static.chatboxai.app`(7 处 `picUrl`,走 `Avatar.tsx` 的本地 fallback);提供方设置页的 Setup guide 去链接留文字 |
| `c27042c6` | release 改用本仓库自己的密钥签名(`android/app/build.gradle` 条件式读 `keystore.properties`;`android/.gitignore` 放开 `*.jks` / `*.keystore` / `keystore.properties`,见 5.3) |
| `107fd0f0` | 把安卓端的结论写成第 5 章 + 6.11–6.20 + 7.2 + 9.2/9.3(纯文档) |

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
| `android/app/src/main/java/jfyt/chatbox/app/DocumentSaverPlugin.java` | 补回上游丢失的原生插件(见 6.15) |
| `android/app/src/main/java/jfyt/chatbox/app/MainActivity.java` | 手动 `registerPlugin(DocumentSaverPlugin.class)`(见 6.12) |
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

2026-09-20 把 `storeFile` 从 `D:/work2/...` 改到 `../keys/...` 后实测:`BUILD SUCCESSFUL`,产物与改路径前**逐字节相同**(`D1CE354E…`),证书仍是 `F1:22:CC:56:…` —— 三个证据齐了才敢说"换路径没换密钥"。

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

顺序很重要:`mobile:sync:android` = `build:renderer && delete-sourcemaps && cap sync android`。**sourcemap 清理必须发生在 `cap sync` 之前** —— `cap sync` 会把 `release/app/dist/renderer` 整个拷进 `android/app/src/main/assets/public/`。历史上这两步的顺序错了,结果 389 个 `.map` 直接进 APK(见 6.17)。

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

### 6.1 有 11 个测试失败 —— 那是**基线**,别去修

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

### 6.2 `custom_win_sign.js` / `release-win.sh` 上游 main 分支缺失

`electron-builder.yml` 引用 `./custom_win_sign.js`,但该文件只存在于**悬空提交** `1629a9fc`(不属于任何分支)。`resolveFunction()` 在模块缺失时会**抛错终止构建**。

已从该提交恢复。缺失的还有 `release-win.sh`(`pnpm release:win` 用)和 `.erb/scripts/delete-source-maps-runner.js`(`pnpm build:web` 与 `pnpm mobile:sync:android` 都会调它,已从悬空提交 `f0ab83a7` 恢复)—— 前者不影响 Windows 打包。

### 6.3 显示器 150% 缩放 → 应用渲染成窄屏布局

本机 `devicePixelRatio = 1.5`,窗口 1027 物理像素只等于 471 CSS 像素,低于 MUI 的 `sm` 断点,应用会走**移动端布局**(设置侧栏不显示)。

用 CDP 强制桌面视口来观察真实布局:

```powershell
& "$node22\node.exe" .tools\tooling\cdp-eval.mjs --file .tools\tooling\cdp-expressions\probe-desktop.js --viewport 1400x900
```

### 6.4 Electron 窗口可能启动即隐藏

`IsWindowVisible` / `WS_VISIBLE` 为 false 时窗口不可见(启动期竞争导致)。用 `.tools/tooling/list-windows.ps1` 检查。

### 6.5 三个 userData 目录,别搞混

| 场景 | 目录 | 来源 |
|---|---|---|
| dev | `%APPDATA%\xyz.chatboxapp.ce` | 根 `package.json` 的 `productName` |
| 打包版 | `%APPDATA%\jfyt.chatbox.app` | `release/app/package.json` 的 `productName` |
| 官方版 | `%APPDATA%\xyz.chatboxapp.app` | **用户真实数据,禁止访问** |

安卓端的数据在设备上:`/data/data/jfyt.chatbox.app/`(SQLite 在 `databases/`,应用日志在 `files/chatbox-app.log`)—— 与官方 APK 的目录天然隔离。

### 6.6 已修掉的死代码,别改回去

`model.injectDefaultMetadata`(声明在 `src/shared/models/abstract-ai-sdk.ts`,由 provider 定义从 `globalSettings` 赋值)**至今没有任何地方读取**。真正的门控在 `agent-harness.ts` 用 `globalSettings.injectDefaultMetadata` 直接判断。在 provider 层"补上读取"是错误做法。

### 6.7 `useChatboxAIModels` 曾是无条件联网点

它**不登录也会**在挂载时请求 chatboxai.app 拉模型清单。现已 `enabled: false` 并返回空目录。改动它时注意保持这个性质。

### 6.8 安装目录由**两部分**决定,只看 `productName` 会判断错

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

### 6.9 locale JSON 改写的安全做法

14 个语言文件按英文源串为 key。手动追加 key 前**先做字节级 round-trip 校验**(`json.dumps(data, indent=2, ensure_ascii=False) + "\n"` 必须能完整复现原文件),否则会重排 1400+ 条无关条目。只需补 `en` / `zh-Hans` / `zh-Hant`,其余回退到 `en`(`fallbackLng: 'en'`)。

### 6.10 URL 协议不由安装器注册 —— 卸载必须手动清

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

### 6.11 非 special scheme 的 URL 解析**随 WebView 版本漂移** —— 所以手写 `parseDeepLinkTarget()`

`mobile_platform.ts` 原先用 `new URL(link).hostname === 'provider'` 判断深链目标。对**非 special scheme**(URL 标准不认识的自定义 scheme,包括我们的 `jfyt-chatbox`),解析器**不把 `://` 之后当成 authority**。同一份输入在不同运行时上结果不同:

| 环境 | `new URL('jfyt-chatbox://provider/import?config=x')` |
|---|---|
| 模拟器 · WebView **124**.0.6367.219 | `hostname=""` `pathname="//provider/import"` → 匹配**失败** |
| 真机 · WebView **131**.0.6778.260 | `hostname="provider"` `pathname="/import"` → 与 Node 一致 |
| Node 22 | `hostname="provider"` `pathname="/import"` |

所以根因不是"安卓上必然失败",而是**在部分 WebView 版本上失败**。Android WebView 是**独立于固件更新**的组件,124 这个量级的版本仍在大量使用;而只在新设备上验证会漏掉它。修法是手写拆分(`src/shared/deep-link.ts` 的 `parseDeepLinkTarget()`),让行为跨版本一致,契约用 Node 上的单元测试锁住。

**教训(值得记住)**:一个只在旧运行时复现的缺陷,只用一台新设备验证会漏掉,只用旧模拟器验证又会误判影响面 —— **两边都测**才得出准确结论。

### 6.12 Capacitor 7 的插件自动发现**只覆盖 npm 安装的插件**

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

### 6.13 MIUI 禁止 `adb shell input` 与 `settings put` —— 自动化点击/唤醒在这台设备上不可行

在这台真机(Redmi 24069RA21C / Android 15 / MIUI)上**实测**(2026-09-20,设备 `248311d1`):

| 命令 | 结果 |
|---|---|
| `adb shell input tap 5 5` | `SecurityException: Injecting input events requires the caller … to have the INJECT_EVENTS permission`(exit 255) |
| `adb shell input keyevent 26` | 同一条 `INJECT_EVENTS` 异常(exit 255);**实测它并没有把息屏的设备唤醒**(`mWakefulness` 仍为 `Dozing`) |
| `adb shell settings put system screen_off_timeout 60000` | `SecurityException: com.android.shell was not granted this permission: android.permission.WRITE_SETTINGS`(exit 255) |
| `adb shell settings get system screen_off_timeout` | 正常(exit 0)—— **读**没被禁,只有**写**被禁 |

根因:MIUI 收紧了 shell 用户的这两项授权(原生 Android 的 `shell` 用户通常持有 `INJECT_EVENTS`,并有 `settings put` 的 appop 例外)。

**后果(实际操作上最重要的一点)**:`android-acceptance.ps1` 的**第 2 步「屏幕必须是醒的」是硬失败前置条件**,而它尝试的 `input keyevent 26` 唤醒在本机**不会成功**。所以跑验收前**必须人工点亮并解锁手机**,否则第 2 步直接 FAIL,而且后续所有视觉断言都会失去意义(见 6.14)。

> ⚠️ `android-acceptance.ps1` 里那条注释说「`input keyevent 26` 在 MIUI 上仍能唤醒屏幕」—— **就本机实测而言这句是错的**(实测未能唤醒)。当时通过的那一轮里设备本来就是 `Awake`,所以那条回退路径从未被真正走到。接手时以本节的实测为准。

### 6.14 设备息屏锁屏时 `screencap` 返回**逐字节相同**的黑帧 —— 会让所有视觉检查真空通过

设备处于 `mWakefulness=Dozing` / `mDreamingLockscreen=true` 时,`screencap` 只返回全黑帧。危险的地方不在画面难看,而在**判据失效**:「没读到文字」与「没有任何可断言的内容」无法区分,于是所有视觉检查**真空通过**。实测后果:验收脚本报了一个干净的 PASS,而它的两张截图都是空白。

**确定性证据**:对 `D:\work2` 下那批可疑截图算 SHA256,发现 **9 个文件、9 个不同时刻、逐字节完全相同**(都是 19,233 B,共享同一个哈希);设备唤醒后的截图**每个哈希都不同**且大 3–5 倍。

所以脚本现在做两件事:**把屏幕状态提升为前置条件并硬失败**,并且**比对本次截图与上一张的 SHA256 —— 相同即判失败**(尺寸阈值只能说"可疑",哈希相同是"确定没重绘")。写新的设备端检查时请照抄这两条,不要退回按文件大小判断。

### 6.15 `DocumentSaver` 原生插件的来龙去脉:上游丢了,我们补回来了

渲染层一直在调 `DocumentSaver`:`src/renderer/platform/filter_writer.ts` 有 **5 处** `AndroidDocumentSaver.saveFile({ sourceUri, suggestedName, mimeType })`,经 `src/renderer/platform/android_document_saver.ts`(`registerPlugin<…>('DocumentSaver')`)发出。

但 **Java 侧从没提交过** —— 上游用 `npx cap add android` 现场生成平台工程、不在仓库里保留原生源码,这个插件就这样丢了。后果:安卓端「导出会话/导出文件」在第一次调用时就失败。

现已补回:`android/app/src/main/java/jfyt/chatbox/app/DocumentSaverPlugin.java`,并在 `MainActivity` 手动注册(见 6.12)。行为是走 SAF 的 `ACTION_CREATE_DOCUMENT` 让用户选目标,然后**在本进程内**流式拷贝(`@capacitor/filesystem` 写出的临时文件在应用自己的 cache 里,用自己的 `ContentResolver` 直接读、不把 `file://` 交给别的应用,把授权面缩到只剩输出文档);用户取消时以 `SAVE_CANCELED` / `"Save canceled"` reject —— 这个**码与文案是 `filter_writer.ts` 里 `isSaveCanceledError()` 逐字匹配的**,改一处必须改另一处。

### 6.16 非桌面端曾因「解析器选项列表为空」整体崩溃(已修,别改回去)

`DocumentParserSettings.tsx` 的 `ALL_PARSER_OPTIONS` 在移除 Chatbox AI 之后只剩 `local` 与 `mineru`,而**两项都被标了 `desktopOnly: true`** → 任何 `platform.type !== 'desktop'` 的环境过滤出**空数组** → `parserOptions[0].value` 抛 `TypeError: Cannot read properties of undefined (reading 'value')`,页面被错误边界接管。

- **安卓必然命中**(`type === 'mobile'`),**Web 版同样命中**(`type === 'web'`)—— 所以这是 Windows 定制留下的、当时没暴露的缺陷,不是安卓新问题
- `local` 被标 `desktopOnly` 本身就是错的:`MobilePlatform.parseFileLocally` 与 `WebPlatform.parseFileLocally` **都实现了**(走 `parseFileLocallyInBrowser`);只有 `mineru` 真的不可用

修法:纯逻辑抽到 `src/renderer/components/settings/documentParserOptions.ts`(`ALL_PARSER_OPTIONS` / `getAvailableParserOptions` / `resolveCurrentParserType`),`local` 恢复全平台可用,`resolveCurrentParserType` 对空列表做守卫,并新增 10 个用例的回归测试(含"列表永不为空"与"任一平台都不再提供 chatbox-ai")。

### 6.17 `rimraf` 的 `glob` 选项在 Windows 上匹配不到 `**/*.js.map`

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

### 6.18 Windows PowerShell **5.1** 的 `ValueFromRemainingArguments` 会让调用永久挂起而不报错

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

### 6.19 验收脚本的判据比被测对象更容易出错

`android-acceptance.ps1` 第一版给出的结论是**错的**,四个缺陷的根因全在**判据**上,不在被测应用。先怀疑脚本、再用对照实验定位,而不是去改被测对象:

| # | 症状 | 根因 | 修法 |
|---|---|---|---|
| 1 | 脚本**无限挂起** | 见 6.18 | 单字符串参数 + 内部拆分 |
| 2 | 假失败:`navigation callback was not registered` | `am start` 后固定等 8 秒不够;`appUrlOpen` 在 React 注册导航回调**之前**到达是正常现象,`triggerNavigation()` 会打印该警告 | 删掉这条弱判据;改为**等应用就绪**(轮询 logcat 里的 `SplashScreen.hide`)+ **用 OCR 验证最终落在哪个页面** |
| 3 | 假通过:19,233 B 空白截图判 `OK` | 见 6.14 | 屏幕状态提升为硬前置 + 两次截图 SHA256 比对 |
| 4 | 假失败:`crash buffer -- non-empty` | 崩溃缓冲里那条是**探测屏幕状态时我自己**跑 `svc power stayon true` 让 `com.android.commands.svc` 崩的记录,与应用无关;且 `logcat -c` **不会**清 crash buffer | 启动**前**快照 crash buffer,结束时只把**新增且含本应用包名**的条目判为失败 |

**教训**:一个"能跑完"的验收脚本,如果判据错了,比没有脚本更危险 —— 它会给出**确定的错误结论**。

### 6.20 CDP 移动端脚手架也要按真实调用形状桩

无 SDK 也能验移动端 UI:把 `mobile_app` 产物起成静态站点,在 `<head>` 最前注入 Capacitor 桥桩,用无头 Edge + CDP 读真实 DOM。脚手架本身的坑(前四条已写进 `.tools/tooling/serve-mobile-build.mjs` 的注释,重走会浪费一小时):

1. **只设 `window.Capacitor` 无效** —— `@capacitor/core` 求值时会 `win.Capacitor = createCapacitor(win)` 覆盖它,并把平台定为 `'web'`。平台判定顺序是 `CapacitorCustomPlatform` → `window.androidBridge` → `'web'`
2. **只给平台不够** —— 插件只有通过 `cap.PluginHeaders` 才会走原生实现,没有 headers 时 Android 无实现可解析
3. **`getPlatform()` 返回 `'web'` 的后果是误导性的** —— SQLite 解析到 **web 实现**,报 `The jeep-sqlite element is not present in the DOM!`,应用在存储水合阶段就死,永远不挂载
4. **SQLite 桩必须是真实现** —— 全返回空结果会让存储迁移"写了版本号→读回来是空→要求重启"**无限循环**;实现内存版 `key_value(key,value)` 表即可(应用只用这一张表)
5. **Edge 必须独立进程启动** —— 用管道(`| Select-Object`)接 `msedge.exe` 的 stdout 会连带把浏览器杀掉,CDP 端口随即消失;要用 `Start-Process -PassThru`

### 6.21 一个判据可以**在某个构建类型上永远失败**,也可以**永远不会失败**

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

---

## 7. 验证方法与工具

`.tools/tooling/` 下的脚本都是可复用的,不依赖本次会话:

### 7.1 桌面 / Windows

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

### 7.2 安卓

| 脚本 | 用途 |
|---|---|
| `verify-android-identity.cjs` | 安卓身份与深链 scheme 交叉校验(8 项)。深链部分**解析 intent-filter 区块**,要求 `VIEW`+`DEFAULT`+`BROWSABLE` 齐备且 scheme 匹配,并检测重复 filter —— 已用**变异测试**(抽掉 `BROWSABLE`)验证它真的会 FAIL,不是橡皮图章 |
| `android-acceptance.ps1` | **真机/模拟器端到端验收**:安装 → 包存在 → 启动 → 进程存活 → 前台 → 截图(校验 PNG 魔数 + 与上一张哈希比对) → 崩溃扫描 → 深链 4 项(scheme 已注册 / 已投递 / 未报 unhandled / OCR 确认落在哪一页) → 数据目录 → 卸载 → 确认零残留 → 复装复启 → 最终卸载。**退出码 0/1,可当发布闸门**;`-Untrusted` 跳过破坏性步骤。用法:`-Device <adb serial>`、`-Apk <path>`(默认 debug 包)、`-DeepLink <url>` |
| `serve-mobile-build.mjs` | 起静态站点 + 注入 Capacitor 原生桥桩(平台 / custom platform / PluginHeaders / nativePromise / 状态化 SQLite),供无 SDK 的 DOM 验证 |
| `cdp-console.mjs` | 抓控制台与未捕获异常(CDP 会回放 attach 之前的条目,故能诊断"已经崩掉的页面") |
| `verify-deeplink-on-device.mjs` | 用 CDP 直连**真机 WebView**,复测深链 URL 解析行为(用来对比不同 WebView 版本) |
| `scan-apk-exclusions.mjs` | **解包 APK** 扫描禁用字符串(编译后 web bundle + 资源表),而不是只读源码 —— 因为压缩、代码分割、资源打包才决定什么真正进了产物 |
| `dump-prompt-assembly.ts` + `vitest.prompt-assembly.config.ts` | prompt 组装 4 CASE 证据生成器(桌面 / 移动端两种构建标志各跑一次) |

### 7.3 复现两端验证的正确方法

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

**安卓真机验收**(先人工点亮并解锁屏幕,原因见 6.13):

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

**工具链铁律**:用 `$repo\.tools\node22\node.exe`,**别用系统 Node 24**(`.npmrc` 里 `engine-strict=true` 会拒);**别试 `& pnpm.cmd`**(corepack 路径解析会炸),直接调 `node_modules\vitest\vitest.mjs` / `node_modules\typescript\bin\tsc` / `node_modules\@biomejs\biome\bin\biome`。

---

## 8. 隐私与协作约定

1. **禁止读取 `%APPDATA%\xyz.chatboxapp.app`** —— 那是用户安装的正式版数据,内含其「已归档对话」与「我创建和添加的搭档」,用户明确要求不要访问
2. **禁止读取 `C:\Users\Administrator\Desktop\work\截图\`** 之外无关的个人目录
3. **删除非本次工作的文件前必须先征求用户同意**(用户担心存储空间)
4. 调试请用 dev 或打包版自己的 userData 目录,不要碰正式版
5. 用户使用中文,交流与文档用中文
6. **仓库外有三处重要资产不要误删**:`D:\work2\keystore\`(安卓发布密钥的**第二份**副本 + 凭据;权威副本在仓库内 `android/keys/`)、`D:\work2`(Android SDK / JDK 21 / Gradle 缓存)、`D:\work2\delivery\`(交付副本)。密钥的两份都要留 —— 理由见 5.3
7. **密钥就放在 `android/keys/` 里**,由该目录的默认拒绝 `.gitignore` 保护。提交前仍然要 `git status --porcelain` 目视确认一次(见第 10 章待办 #2)

---

## 9. 当前产物

### 9.1 Windows 安装包

**产物集中在 `artifacts/`**(该目录被 `.git/info/exclude` 排除,**不进版本库**;`release/build/` 每次打包会被清空,这个目录不会):

| 文件 | 说明 |
|---|---|
| `Chatbox_by_JFYT-1.23.3-Setup.exe` | 安装包,**同时含 x64 与 arm64**,245,077,866 B(233.7 MB) |
| `...Setup.exe.blockmap` | 增量更新用 |
| `alpha.yml` | electron-builder 更新元数据 |
| `README.md` | 该目录的说明 |

SHA256:`8C9D541EEB2E283160D04D91F743FB5559E70E0E93CEA120C0F0E9C26A61C564`

免安装版(x64)在 `release/build/win-unpacked/`;arm64 免安装版已删(安装包里仍含 arm64)。

### 9.2 安卓 APK

**产物集中在 `artifacts/`**(该目录被 `.git/info/exclude` 排除,**不进版本库**)。构建中间产物在 `android/app/build/outputs/apk/` 下,也被 `android/.gitignore` 排除;`release/build/` 每次打包会被清空,这两个目录不会:

| 种类 | 位置 | 字节 | SHA256 |
|---|---|---|---|
| **release(已签名,发这个)** | `artifacts/Chatbox_by_JFYT-1.23.3-android-release-signed.apk` | **34,024,502**(32.45 MB) | `D1CE354E52D77420FF509E73A9493BA12E48F2CFD59E1CE5C2E240977DBCDCDF` |
| debug(排查用) | `artifacts/Chatbox_by_JFYT-1.23.3-android-debug.apk` | **52,644,062**(50.21 MB) | `9C1BBF170198C71EBB3180F83C33B6976821A0DFEF8236A49CD942A3F186690A` |
| 构建中间产物 | `android/app/build/outputs/apk/{release/app-release.apk, debug/app-debug.apk}` | 同上 | 同上 |
| 交付副本 | `D:\work2\delivery\Chatbox_by_JFYT-1.23.3-{release-signed,debug}.apk` | 同上 | 同上 |

签名:release 用本仓库自己的密钥(`F1:22:CC:56:…`,见 5.3);debug 用 debug key(`4D:E7:24:13:…`)。两者不同 = release 没被 debug key 顶替。

**`app-release-unsigned.apk` 已经不存在了** —— 配置签名后 `assembleRelease` 直接产出 `app-release.apk`。历史上那份 unsigned 包是 46,799,448 B,`EBADD010…`,只作历史记录保留在这份文档里,磁盘上已没有。release 体积从 44.63 MB 降到 32.45 MB 的主因就是 sourcemap 清理真的生效了(见 6.17)。

复核命令(重算 `artifacts/` 里两个 APK 的哈希):

```powershell
Get-ChildItem "$repo\artifacts" -Filter *android*.apk |
  ForEach-Object { "{0}`n  {1} B  {2}" -f $_.Name, $_.Length, (Get-FileHash $_.FullName -Algorithm SHA256).Hash }
```

两个包的 `aapt2 dump badging` 一致:`package: name='jfyt.chatbox.app' versionCode='1023003' versionName='1.23.3'`、`application-label:'Chatbox by JFYT'`、`minSdkVersion:'23'`、`targetSdkVersion:'35'`。

### 9.3 哪些验收项**已经实测通过**

| 验收项 | 结论 | 证据 |
|---|---|---|
| 身份交叉校验 | **8/8**(appId 与 Windows 一致、合法包名、strings/gradle/manifest 三处一致、深链 scheme 与 `deep-link.ts` 一致) | `verify-android-identity.cjs` |
| 深链真实编译进 APK | ✅ 两条独立证据:manifest-merger 报告 + `aapt2 dump xmltree` 读出 `scheme="jfyt-chatbox"` 且同 filter 内有 `VIEW`+`DEFAULT`+`BROWSABLE` | 报告 §10.2 |
| 身份校验脚本本身有牙 | ✅ 变异测试(抽掉 `BROWSABLE`)→ `FAIL  deep-link scheme is not routable`,`7/8 checks passed (exit 1)`;还原后 8/8、`git diff` 为空 | 报告 §10.3 |
| **真机端到端验收(18/18,两种构建各一轮)** | ✅ **exit=0**:安装 → 包存在 → 启动+renderer 就绪 → 进程存活 → 前台 → 截图 → 崩溃扫描空 → 深链 4 项(scheme 已注册 / 已投递 / 未报 unhandled / **OCR 确认落在提供方设置页**) → 数据目录 → 卸载 → 零残留 → 复装复启 → 最终卸载。debug 包 61.9 s 通过(`.tools/evidence/android-acceptance-final.log`);**release 包 2026-09-20 复测同样 18/18** | 两条日志 + 见 9.3 |
| 深链端到端 | ✅ 第 13 步 OCR 读出 `OpenAI / Gemini / Claude / DeepSeek / …` 与「设 置」—— 深链真的把应用导到了 `/settings/provider` | 同上 |
| 网络隔离 | ✅ `chatboxai.app` 请求从 **29 次 → 0 次**,探针里 `externalHosts` 只剩第三方 `models.dev`(用户决定保留) | 报告 §3 |
| 移动端真实 DOM | ✅ 应用完整挂载;`Chatbox AI` 字样、升级 CTA、敌意域名文本**均不存在**;设置导航里 mcp / 知识库 / 技能 / agent 模式**四项全部不存在**;提供方列表不含 Chatbox AI | 报告 §6.2 / §6.4 |
| 文档解析器默认值 | ✅ UI 实测值 = `local`(中文显示「内置解析」),错误边界不再接管 | 报告 §6.5 |
| APK 产物字符串审计 | ✅ 解包 1,335 个 zip 条目、扫描 594 个:命中项已逐条定性为死常量/文案/不可达;第四批改动后 `static.chatboxai.app` 与 `docs.chatboxai.app` **0 命中** | 报告 §11 / §15.1-15.2 |
| sourcemap 清理 | ✅ 从「删 2 个、残留 391 个」变为 `deleteSourceMaps: removed 389 source map file(s)`;当前 `assets/public` 里 `.map` = 0 | 报告 §15.3 |
| prompt 注入修复(桌面 + 移动端) | ✅ 4 个 CASE 的 `identical` 全为 `false`,OFF 分支五个注入标记全为 0;两份证据逐行 diff 仅 17 行且全部可解释 | 报告 §3.1 / `PROMPT-DUMP-STATUS.md` |
| 类型检查 | ✅ `pnpm run check` exit 0 | — |
| 全量测试零新增失败 | ✅ 失败集合与基线逐条一致(见 6.1) | `full-suite-final.log` |

**release 包已跑完整验收:18/18,exit=0(2026-09-20 复测)。** 签好名的 release APK 走完了 `android-acceptance.ps1` 全流程 —— 安装 → 启动 → 深链落到提供方设置页(OCR 三个锚点 `OpenAI`/`Ollama`/`SiliconFlow` 同时命中)→ 卸载零残留 → 复装复启 → 最终卸载。命令:

```powershell
& "C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe" `
  -File .tools\tooling\android-acceptance.ps1 -Device <serial> `
  -Apk artifacts\Chatbox_by_JFYT-1.23.3-android-release-signed.apk
```

两个前提:先**人工点亮并解锁屏幕**(见 6.13),并且由于 release 与 debug 签名不同,**安装前要先卸载另一个**。

> 历史:第一次对 release 跑该脚本时报 **17/18**,唯一失败项是「logcat 里没有 `App URL opened`」。查证后确认那是**判据缺陷而非应用缺陷**(release 包不可调试,该日志不进 logcat),修掉判据后同一个 APK 得 18/18。详见 6.21。

### 9.4 Windows 完整安装/卸载实测结果(已跑通,不是静态推断)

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

## 10. 待办

| # | 事项 | 说明 |
|---|---|---|
| 1 | Windows 安装包**未签名** | 需设 `SM_API_KEY` + `SM_KEYPAIR_NAME`(SSL.com eSigner);钩子 `custom_win_sign.js` 已就位。未签名时 Windows SmartScreen 会拦截提示 |
| 2 | 提交前先 `git status --porcelain` 确认密钥不在列表里 | `android/keystore.properties` 靠 `.gitignore` 挡着,但它一旦被误提交,泄露的是这个 `applicationId` 的签名密钥。**别顺手 `git add -A` / `git add -f`** —— 逐条列文件名,或先看一眼 status 输出 |
| 3 | ~~release APK 未跑完整验收~~ **已完成** | 2026-09-20 复测:**18/18,exit=0**。详见 9.3。这一条留在这里是为了记录 `android-acceptance.ps1` 的判据曾被修过两次(见 6.21)—— 若将来改判据,记得对**两种构建类型**各跑一遍 |
| 4 | 安卓端窗口标题与图标仍是 Capacitor 生成的默认图 | `android/app/src/main/res/mipmap-*` / `drawable*/splash.png` 是 `cap add android` 生成的默认图标。用户此前对 Windows 图标明确表示**暂不换**,安卓端同此 |
| 5 | `models.dev/api.json` | 目前**唯一**残留的外部请求(第三方开源模型目录,提供模型选择器的补全信息)。用户已拍板**保留** —— 断掉不影响聊天 |
| 6 | `DocumentSaver` 只在单台设备验过 | 真机端到端**已实测通过**(见 6.15 与报告 §15.5):200,045 字节的导出文件与源文件 SHA256 逐字节一致,取消路径的 `SAVE_CANCELED` 契约也验过。未覆盖的是**其它 ROM** 的 DocumentsUI 变体,以及 Debug 之外构建类型的回归 |
| 7 | 安卓端被断掉的三个旧联网行为 | `useVersion` 的版本检查、`RemoteDialogWindow` 的远程弹窗、`useCopilots` 的搭档列表现在都在**数据层早返回**(调用点与 UI 都还在)。要恢复只需删掉那一行 early return,逐条位置见报告 §3 |
| 8 | 发布渠道仍是占位 | `electron-builder.yml` 的 `publish` 指向 `example.invalid`,要分发前需改成自己的更新源并重新启用 `app-updater` |
