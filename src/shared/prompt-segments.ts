/**
 * 「预览完整提示词」用:把组装结果拆成**带来源标签的段**。
 *
 * 背景:一个请求的 system 内容是多处拼起来的 —— 搭档提示词(chat 模式的会话
 * system 消息)、agent 身份句、Soul(含搭档 overlay)、Memories、工具指令、Runtime
 * 元数据;此外还有挂在用户消息尾部的 `<system-reminder>` 时间提醒。用户想知道
 * 「这句到底是谁加的」,就必须知道每段的边界。
 *
 * 硬约束(整个设计的立足点):
 *
 *     joinPromptSegments(segments) === 真实组装出来的字节
 *
 * 所以这里的段**不是**"另拼一份近似文本",而是真实拼接过程的分解:每个组装函数都
 * 改成「构造段数组 → join」,`join` 的结果就是它原本 return 的那个字符串。于是预览
 * 读到的段与真正发出去的请求**由构造保证一致**,不依赖谁记得同时改两处。
 *
 * `text` 含该段自己的前后空白与分隔换行(即它在最终文本里占的**确切字节**),这样
 * join 才是恒等式;展示时按需 trim。
 */

export type PromptSegmentKind =
  /** chat 模式:会话里那条 system 消息(搭档提示词;agent 模式下它改走 soul overlay)。 */
  | 'copilot-prompt'
  /** agent 模式:固定身份句(You are Chatbox agent… / Current platform)。 */
  | 'agent-identity'
  /** `## Soul` 段的外壳与 Soul 正文(搭档 overlay 前后会各出现一次,预览时相邻合并)。 */
  | 'soul'
  /** `## Memories` 段。 */
  | 'memories'
  /** 工具指令 + 全局回复语言指令。 */
  | 'tool-instructions'
  /** `Additional info for this conversation:` / `## Runtime` 元数据块。 */
  | 'runtime-metadata'
  /** 挂在用户消息尾部的 `<system-reminder>` 时间提醒(**不在 system 内容里**)。 */
  | 'time-reminder'

/** 段在请求里的落点。预览必须把 `user-tail` 与 system 内容分开说,否则会误导。 */
export type PromptSegmentPlacement = 'system' | 'user-tail'

export interface PromptSegment {
  kind: PromptSegmentKind
  /** 这一段在最终文本里占的确切字节(含自己的前后空白)。 */
  text: string
  /** 缺省即 `system`。 */
  placement?: PromptSegmentPlacement
  /** 给预览看的补充说明(如"它被合并进对应的用户消息轮次")。 */
  note?: string
}

export function joinPromptSegments(segments: readonly PromptSegment[]): string {
  return segments.map((segment) => segment.text).join('')
}

/**
 * 只在**展示**时用:相邻的同来源、同落点段合并成一段。
 *
 * Soul 会被搭档 overlay 切成两段(外壳 → overlay → `</soul>`),不合并的话预览里
 * 会出现两条 `## Soul` 条目,读起来像重复。合并**不改变 `text` 的拼接结果**。
 */
export function mergeAdjacentPromptSegments(segments: readonly PromptSegment[]): PromptSegment[] {
  const merged: PromptSegment[] = []
  for (const segment of segments) {
    const previous = merged[merged.length - 1]
    if (
      previous &&
      previous.kind === segment.kind &&
      (previous.placement ?? 'system') === (segment.placement ?? 'system')
    ) {
      merged[merged.length - 1] = { ...previous, text: previous.text + segment.text }
      continue
    }
    merged.push({ ...segment })
  }
  return merged
}
