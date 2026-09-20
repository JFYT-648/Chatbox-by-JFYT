# .tools —— 工具链、脚本与验证材料

> **只有 `tooling/` 与本文件进版本库**;`node22/` 与 `evidence/` 由 `.git/info/exclude` 排除,
> 只存在于本地。所以别人 clone 下来的检出里既没有便携 Node,也没有那些日志与截图 ——
> 文档引用它们的地方,只在你自己的机器上点得开。
> 面向 agent 的主文档在仓库根目录的 `AGENTS.md`。

---

## 目录结构

```
.tools/
├── node22/        便携版 Node v22.14.0（本地，不进版本库）
├── tooling/       可复用脚本，见下表（在版本库里）
└── evidence/      验证证据：日志与截图（本地，不进版本库）
```

---

## `node22/`

`pnpm install` 会因为 `.npmrc` 里的 `engine-strict=true` 拒绝系统 Node v24。
这个便携版就是为此准备的,**所有命令都通过它执行**:

```powershell
$repo   = '<你的检出路径>'
$node22 = "$repo\.tools\node22"
$env:PATH = "$node22;" + $env:PATH
& "$node22\pnpm.cmd" <命令>
```

来源:官方 `node-v22.14.0-win-x64.zip`(解压后的 zip 在 `scratch/` 里,可删)。

---

## `tooling/`

| 脚本 | 用途 | 典型用法 |
|---|---|---|
| `install.ps1` | 一键装依赖(自动切 Node 22 + 配镜像) | `& .tools\tooling\install.ps1` |
| `cdp-eval.mjs` | 用 Chrome DevTools 协议读写运行中的应用 | 见下 |
| `cdp-expressions/` | 现成的页面表达式,配合 `cdp-eval.mjs --file` | |
| `capture-ui.mjs` | CDP 截图(自动强制 1400x900 桌面视口) | `node .tools\tooling\capture-ui.mjs` |
| `ocr.ps1` | Windows 内置 OCR(中/英),给读不了图的模型用 | `powershell -File ocr.ps1 -Path x.png` |
| `list-windows.ps1` | 枚举窗口 + `WS_VISIBLE`(排查窗口不可见) | `powershell -File list-windows.ps1` |
| `capture-window.ps1` | 按窗口句柄抓图(Chromium 用的是 `PW_RENDERFULLCONTENT`) | `powershell -File capture-window.ps1` |
| `read-asar-pkg.mjs` | 不解包读 asar 内的 `package.json` | `node read-asar-pkg.mjs <app.asar>` |
| `verify-identity.cjs` | **复现 electron-builder 的命名逻辑**;并交叉校验卸载脚本里的协议名 | `node verify-identity.cjs` |
| `find-in-binary.cjs` | 在二进制里查 UTF-16LE / UTF-8 字符串 | `node find-in-binary.cjs <exe> "文本"` |
| `snapshot-install.ps1` | **快照安装/卸载会碰到的所有位置**,两次 diff 即残留清单 | 见下 |

### CDP 用法

应用需带调试端口启动:

```powershell
& "$node22\pnpm.cmd" exec electron-vite dev -- --remote-debugging-port=9333
```

然后:

```powershell
# 直接求值
& "$node22\node.exe" .tools\tooling\cdp-eval.mjs "document.body.innerText.slice(0,500)"

# 用现成表达式 + 强制桌面视口（本机 150% 缩放会触发窄屏布局，见 AGENTS(下).md 的 P.3）
& "$node22\node.exe" .tools\tooling\cdp-eval.mjs --file .tools\tooling\cdp-expressions\probe-desktop.js --viewport 1400x900

# 截图
node .tools\tooling\capture-ui.mjs
```

`cdp-expressions/` 里已有的表达式:

| 文件 | 作用 |
|---|---|
| `probe-desktop.js` | 一次性检查:设置侧栏、模型提供方列表、对话设置的元数据说明展开 |
| `probe-settings.js` / `probe-settings2.js` / `probe-settings3.js` | 逐步调试设置页导航的中间产物 |
| `probe-viewport.js` | 打印 `innerWidth` / `devicePixelRatio` / 断点匹配情况 |
| `dump-screen.js` | 打印完整 `body.innerText` + 顶层 DOM 结构 |

---

## `evidence/`

> ⚠️ **本目录不进版本库**(里面是日志与界面截图,含本机细节)。下面这张表描述的是**本地那份**;
> 公开仓库里没有它,所以别处引用这些文件名时,只有在你自己机器上才找得到。
> 需要复核时照本节末尾「验证安装/卸载残留」重新生成即可。

| 文件 | 内容 |
|---|---|
| `prompt-assembly-before-after.txt` | **关键证据**:修复前后 system prompt 的真实组装结果(ON/OFF 逐字节相同 → 修复后 OFF 全空) |
| `baseline-test-failures.log` | 在**未改动的上游 commit** 上复跑全量测试的失败清单 —— 判断自己是否引入回归的基准 |
| `install-before.txt` | 安装前的系统快照(基线) |
| `install-after.txt` | 安装后的系统快照 |
| `install-after-uninstall-BEFORE-FIX.txt` | **修复前**的卸载快照 —— 保留了 `jfyt-chatbox` 协议残留,是那个 bug 的证据 |
| `install-after-uninstall-fixed.txt` | **修复后**的卸载快照 —— 与基线 diff 为空,证明零残留 |
| `shots/` | 界面截图(`01-chat-settings-metadata-help.png`、`02-model-providers.png`) |

### 验证安装/卸载残留

```powershell
$ps = "C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe"
& $ps -File .tools\tooling\snapshot-install.ps1 -Out .tools\evidence\before.txt
# 安装 → 启动一次（协议注册发生在运行时，不启动就测不到）→ 卸载
& $ps -File .tools\tooling\snapshot-install.ps1 -Out .tools\evidence\after.txt
Compare-Object (Get-Content .tools\evidence\before.txt) (Get-Content .tools\evidence\after.txt)
```

静默安装/卸载:

```powershell
Start-Process .\artifacts\Chatbox_by_JFYT-1.23.3-Setup.exe -ArgumentList "/S" -Wait
Start-Process "C:\Program Files\Chatbox_by_JFYT\Uninstall Chatbox_by_JFYT.exe" -ArgumentList "/allusers","/S" -Wait
```

需在**已提权**的 shell 中执行,否则会弹 UAC。
