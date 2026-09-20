# Chatbox by JFYT 1.23.3

基于官方 [Chatbox](https://github.com/chatboxai/chatbox) **v1.23.3**(`0cf406cb`)的定制版。

## 这个版本改了什么

1. **「注入默认元数据」开关现在真的生效** —— 上游这个开关是死代码:开与关组装出来的请求**逐字节相同**(见 [chatboxai/chatbox#3929](https://github.com/chatboxai/chatbox/issues/3929))。现在关掉它,模型名、会话时间戳、以及那段说明句都不会再被注入。
2. **不连接官方云服务** —— 遥测、自动更新、远程配置、内置技能的远端同步全部关闭,不请求 `chatboxai.app`。模型仍然用你自己的 API Key 直连各提供方。
3. **独立的打包身份 `jfyt.chatbox.app`** —— 桌面与安卓同一个 ID,可与官方 Chatbox **共存**,两边数据互不干扰。
4. **关闭按钮行为可配置** —— 「设置 → 通用」里有「关闭窗口时退出应用」,默认**开启**(点叉号直接退出应用);关掉它则回到上游那种"只关窗口、留在系统托盘"。
5. **「完整提示词」预览** —— 会话输入框的工具栏按钮(移动端在「对话设置」菜单里)能看到**最近一次真实发出的 system 提示词**,按来源分段(搭档提示词 / Soul / 记忆 / 工具指令 / 运行时元数据),并可一键复制;搭档详情弹窗里也能对某个搭档做预演。
6. **About 页** —— 改为定制版身份,并说明本版本与官方发布版无直接关联。

## 下载

从 [**Releases 页面**](https://github.com/JFYT-648/Chatbox-by-JFYT/releases/latest) 下载 —— 本次发布的两个文件如下:

| 平台 | 文件 | 大小 | SHA256 |
|---|---|---|---|
| Windows | `Chatbox_by_JFYT-1.23.3-Setup.exe` | 233.75 MB | `CF17C7A98F854162A6551204DB65DC9AAF978902BF15E2CDD4D81BB88497BAF1` |
| Android | `Chatbox_by_JFYT-1.23.3-android-release-signed.apk` | 32.46 MB | `DB67815F383C346C8753804C5C762EE2E80C187854F868F6EB4F7920C500CC6B` |

Windows 安装包**同时包含 x64 与 arm64**。

## 已知限制

- **Windows 安装包没有代码签名** —— 首次运行 SmartScreen 会提示"未知发布者",需要手动选"仍要运行"。
- **安卓 release 包与 debug 包签名不同,不能互相覆盖安装** —— 装另一个之前必须先卸载。对外请只分发 release 包。
- 安卓版本轮没有在真机上做过完整验收。
- **自动更新被有意关闭** —— 新版本需要手动下载安装。

## 校验

下载后可以核对哈希(Windows PowerShell):

```powershell
Get-FileHash .\Chatbox_by_JFYT-1.23.3-Setup.exe -Algorithm SHA256
Get-FileHash .\Chatbox_by_JFYT-1.23.3-android-release-signed.apk -Algorithm SHA256
```

安卓 release 包的签名证书指纹:

```
F1:22:CC:56:E9:35:7E:F2:C3:4D:1C:20:09:1A:29:00:90:0C:C4:97:EE:B0:AD:DD:2C:92:4A:F2:A1:89:57:4A
```
