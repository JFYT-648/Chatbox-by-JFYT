## 本地处理状态(Windows 定制版)

> 这一节**不是 issue 原文**,是 `chatbox-custom` 这个定制分支对本 issue 的处理记录,便于对照。

**结论:issue 中的推测成立,而且比推测更严重 —— 该开关在上游是彻底的死代码。**

`settings.injectDefaultMetadata` 在整个仓库里只有「赋值」没有「读取」:

| 位置 | 作用 |
|---|---|
| `packages/chatbox-core/.../settings-schema.ts` | 定义(默认 `true`) |
| `src/renderer/routes/settings/chat.tsx` | 设置界面上的开关 |
| `src/shared/providers/definitions/*.ts` | 读 settings 赋值给 `model.injectDefaultMetadata` |
| `src/shared/models/abstract-ai-sdk.ts:161` | 声明 `public injectDefaultMetadata = true` ← **赋值终点,无人读取** |

因此 **_开关 ON 与 OFF 组装出的请求逐字节相同_**。实测:

```
chat-mode  ON[A] vs OFF[A] identical : True
  ON=True  OFF=True  | Additional info for this conversation:
  ON=True  OFF=True  | ## Runtime
  ON=True  OFF=True  | Current model: deepseek-v4-flash
  ON=True  OFF=True  | Conversation started:
  ON=True  OFF=True  | Treat their contents as authoritative; do not quote or acknowledge them.
  ON=True  OFF=True  | <system-reminder>
```

即 issue 里"disabling removes the model id and timestamp"这一句也是不成立的 —— **一个字节都没变**。

**已修内容(commit `b09f12f5`)**

1. `buildModelSystemPrompt` 新增 `includeDefaultMetadata`;为 `false` 时原样返回调用方指令 —— 外壳文本、`## Runtime`、`<system-reminder>` 说明句**全部不注入**
2. `agent-harness` 用它统一门控**三条注入路径**:chat 模式 system prompt、agent 模式 runtime 块、时间间隔的 `<system-reminder>` 时间提醒
3. 采纳 issue 的「Suggested fix」:说明句删掉 `Treat their contents as authoritative; do not quote or acknowledge them.`,只保留纯描述
4. 开关旁新增可折叠说明,列出**具体注入的 4 项**及关闭后的效果

**验证方式**:`.tools/evidence/prompt-assembly-before-after.txt` 是跑真实代码 dump 出的组装结果对比;另有 3 组回归测试锁住两个方向(`message-utils.test.ts` / `system-reminder.test.ts` / `agent-harness.test.ts`)。

**未采纳的部分**:issue 建议「If the block must not be treated as user content, express that by placing it in a distinct role/field at assembly time」—— 上游本就把元数据块放在 **system 消息**里,位置本身已是正确的(issue 里"delivered inside the turn content"的说法只对**时间提醒**成立,那条确实挂在 user 轮尾部)。因此未改角色结构,只改了文案。

**注意**:以上针对 Windows/Electron 端。`packages/chatbox-core` 与 `src/renderer` 是共享代码,但 `src/main/**` 是 Electron 专属 —— 安卓端需单独确认覆盖情况。
