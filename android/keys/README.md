# 签名材料(不进版本库)

这个目录放的是本 fork 的 **release 签名密钥**。除本文件与 `.gitignore` 外,这里的一切都**不被版本控制**,而且是**默认拒绝**式的忽略(`*` + 白名单),所以不会因为"忘了把新文件名写进 .gitignore"而泄露。

> ⚠️ 本目录的安全前提是**它所在的检出不外传**。别把 `chatbox-custom` 整个推送到任何公开或共享的远端,也别把这个目录复制进任何会被打包的产物。

## 里面有什么

| 文件 | 是什么 |
|---|---|
| `jfyt-chatbox-release.jks` | release 签名密钥(keystore),JKS 格式,别名叫 `jfyt-chatbox`,RSA 4096,有效期 10000 天 |
| `KEYSTORE-CREDENTIALS.txt` | store / key 两套密码,与上面的 keystore **必须一起保管** |
| `README.md` | 本文件 |
| `.gitignore` | 默认拒绝的忽略规则 |

证书身份(用来确认你手上这份没被换过):

```
DN     CN=Chatbox by JFYT, OU=Android, O=JFYT, L=Unknown, ST=Unknown, C=CN
SHA256 F1:22:CC:56:E9:35:7E:F2:C3:4D:1C:20:09:1A:29:00:90:0C:C4:97:EE:B0:AD:DD:2C:92:4A:F2:A1:89:57:4A
keystore SHA256  99FF726FFAA14D4EC834960E91E0F6D62AB89E2C183452BABD2D02FFF1CCAA54
```

随时可以复核(不需要密码):

```powershell
& 'D:\work2\jdk-21.0.2\bin\keytool.exe' -list -v `
  -keystore android\keys\jfyt-chatbox-release.jks -storepass <storePassword>
```

## 谁在读它

`android/keystore.properties`(本身也被忽略)里的 `storeFile` / `storePassword` / `keyAlias` / `keyPassword` 都指向这里,由 `android/app/build.gradle` 在 `hasReleaseKeystore` 成立时读取。

**没有这个目录的检出仍能构建** —— 条件式配置会跳过签名,产出 unsigned release 而不报错,所以构建是可复现的。

## 为什么它这么要紧

`jfyt.chatbox.app` 这个 `applicationId` 的**永久身份**就是这个密钥:

- **丢了它** → 已安装的用户**永远收不到更新**。Android 拒绝安装由不同密钥签名的覆盖包,没有"重置密钥"这种操作,只能让用户卸载重装(会丢数据)。
- **泄露了它** → 任何人都能签出一个可以**覆盖安装在用户手机上**的假更新。

所以 `.jks` 与密码**必须一起**备份,而且要放在**至少两个互相独立的地方**。当前有两份:本目录,以及 `D:\work2\keystore\`。不要只留一份。
