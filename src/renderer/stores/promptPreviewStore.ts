import type { PromptSegment } from '@shared/prompt-segments'
import { create } from 'zustand'

/**
 * 「最近一次真实发出的提示词」—— 预览读的就是它。
 *
 * 为什么不点预览时重新组装一遍:真实组装入口会走 `buildToolsForSession`
 * (枚举 MCP 工具、读技能缓存、按会话状态挑工具),还要刷新会话附件状态;为了看一眼
 * 提示词把这些都跑一遍,既慢又有副作用。而记下来的这一份**按定义**就是实际发出去的
 * 字节 —— 零开销、零意外,也因此不需要"预览与真实请求保持一致"这种口头承诺。
 *
 * 只存内存:重启后要再发一条消息才有新记录(预览弹窗里对这一点有说明)。
 */

export interface PromptPreviewSnapshot {
  /** system 内容的分段;`joinPromptSegments(segments)` 就是真正发出去的 system 字节。 */
  segments: PromptSegment[]
  /** 挂在用户消息尾部的 `<system-reminder>` 时间提醒,**不在 system 内容里**。 */
  timeReminderSegments: PromptSegment[]
  modelId: string
  agentMode: 'on' | 'off'
  toolNames: string[]
  recordedAt: number
}

interface PromptPreviewState {
  bySessionId: Record<string, PromptPreviewSnapshot>
  record: (sessionId: string, snapshot: PromptPreviewSnapshot) => void
  clearSession: (sessionId: string) => void
}

export const usePromptPreviewStore = create<PromptPreviewState>((set) => ({
  bySessionId: {},
  record: (sessionId, snapshot) => {
    // 留在代码里的诊断日志:预览"看得到 / 看不到"完全取决于这次记录有没有落在这个
    // sessionId 上,而 sessionId 有草稿态("new")与持久化态之分 —— 出问题先看这一行。
    console.debug(
      `[prompt-preview] recorded ${snapshot.segments.length} system segment(s) + ${snapshot.timeReminderSegments.length} reminder(s) for session ${sessionId}`
    )
    set((state) => ({ bySessionId: { ...state.bySessionId, [sessionId]: snapshot } }))
  },
  clearSession: (sessionId) =>
    set((state) => {
      if (!(sessionId in state.bySessionId)) return state
      const next = { ...state.bySessionId }
      delete next[sessionId]
      return { bySessionId: next }
    }),
}))

/** 非 React 调用点(生成服务)用这个,避免在那边直接摸 store 的 getState。 */
export function recordPromptPreviewSnapshot(sessionId: string, snapshot: PromptPreviewSnapshot): void {
  usePromptPreviewStore.getState().record(sessionId, snapshot)
}
