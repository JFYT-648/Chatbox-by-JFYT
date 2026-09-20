/**
 * ============================================================================
 * dump-prompt-assembly.ts —— 「注入默认元数据」开关 ON/OFF 的请求组装证据生成器
 * ============================================================================
 *
 * 背景
 *   上游 chatboxai/chatbox#3929:「注入默认元数据」(injectDefaultMetadata) 是死代码,
 *   开关 ON / OFF 组装出的请求逐字节相同。本仓库在 b09f12f5 修好了它:
 *
 *   - src/renderer/packages/model-calls/message-utils.ts
 *       buildModelSystemPrompt(model, additionalInfo, options?)
 *       当 options.includeDefaultMetadata === false 时「原样返回 additionalInfo」——
 *       不注入外壳文本 "Additional info for this conversation: "、不注入 "## Runtime"
 *       段(含 Current model / Conversation started),也不注入 <system-reminder> 说明句。
 *   - src/renderer/stores/session/agent-harness.ts
 *       用 globalSettings.injectDefaultMetadata !== false 门控三条注入路径:
 *         (1) chat 模式 system prompt(走 buildModelSystemPrompt)
 *         (2) agent 模式 runtime 块(harness 内联拼装)
 *         (3) 时间间隔的 <system-reminder> 时间提醒(insertTimeGapReminders)
 *
 * 这个脚本干什么
 *   跑**真实代码**(绝不手写期望字符串),覆盖
 *       chat  模式 × 开关 ON / OFF
 *       agent 模式 × 开关 ON / OFF
 *   共 4 个 CASE。每个 CASE 同时打印:
 *       [A] 内部 coreMessages  (AI SDK ModelMessage[],agent-harness 的产物)
 *       [B] 上游线格式         (OpenAI-compatible wire messages,模型真正看到的东西)
 *   然后给出**规范化后**的对比结论(chat ON vs OFF identical: <true|false>),并断言
 *   OFF 分支完全不含注入内容、ON 分支确实含(即开关是活的,不是恒关)。
 *
 *   另外还有一小节直接对 buildModelSystemPrompt 这个叶子函数做 ON/OFF 对照,
 *   以及一段 ON→OFF 的「被移除内容」集合差,方便人肉复核。
 *
 * 用法(必须从仓库根目录、必须用仓库自带的便携 Node 22)
 * ---------------------------------------------------------------------------
 *   $repo   = '<你的检出路径>'
 *   $node22 = "$repo\.tools\node22"
 *   Set-Location $repo
 *
 *   # 1) 桌面标志
 *   Remove-Item Env:CHATBOX_BUILD_TARGET,Env:CHATBOX_BUILD_PLATFORM -ErrorAction SilentlyContinue
 *   & "$node22\node.exe" node_modules\vitest\vitest.mjs run --config .tools\tooling\vitest.prompt-assembly.config.ts
 *
 *   # 2) 移动端(android)标志
 *   $env:CHATBOX_BUILD_TARGET   = 'mobile_app'
 *   $env:CHATBOX_BUILD_PLATFORM = 'android'
 *   & "$node22\node.exe" node_modules\vitest\vitest.mjs run --config .tools\tooling\vitest.prompt-assembly.config.ts
 *
 *   # 3) 也可以不经 pnpm,直接用仓库脚本:
 *   & cmd /c "`"$node22\pnpm.cmd`" exec vitest run --config .tools/tooling/vitest.prompt-assembly.config.ts"
 *
 * 为什么不直接用 node / tsx 跑:
 *   agent-harness 在 import 期依赖 @/platform、@/storage、@/sandbox 等浏览器/DOM/存储侧模块,
 *   必须用 vitest 的 vi.mock 隔离。所以本体是「vitest 用例」,由同目录的
 *   vitest.prompt-assembly.config.ts 把 include 指向本文件(root = 仓库根)。
 *   (vitest 默认 include 不含 .tools/,所以必须显式给这份 config。)
 *
 * 注意:
 *   - 不要用系统 Node 24 —— .npmrc 里 engine-strict=true,package.json 要求 >=22.13 <23。
 *   - PowerShell 下直接 & "$node22\pnpm.cmd" 会因 corepack 路径解析失败,
 *     直接调 node_modules\vitest\vitest.mjs 最稳。
 *
 * 产物(文件名按构建标志自动选择)
 *   .tools/evidence/prompt-assembly-before-after-desktop.txt
 *   .tools/evidence/prompt-assembly-before-after-android.txt
 *
 * 归一化说明
 *   时间提醒里的 "Current date and time: <YYYY-MM-DD HH:mm (UTC+..)>" 依赖运行时刻与设备时区,
 *   会被替换成 <TS> 后再比较;其余字节原样比较。
 * ============================================================================
 */

import fs from 'node:fs'
import path from 'node:path'
import { expect, test, vi } from 'vitest'

// ---------------------------------------------------------------------------
// 与 src/renderer/stores/session/agent-harness.test.ts 同款的隔离 mock
// (agent-harness 在 import 期就会碰 platform / storage / sandbox / mcp / skills 等)
// ---------------------------------------------------------------------------

const { discoverSkillsMock, getSettingsMock, mcpToolsMock, sandboxProviderMock, skillsChangedListeners } = vi.hoisted(
  () => ({
    discoverSkillsMock: vi.fn(),
    getSettingsMock: vi.fn(),
    mcpToolsMock: vi.fn(),
    sandboxProviderMock: {
      type: 'local',
      init: vi.fn(),
      exec: vi.fn(),
      copyBlobIn: vi.fn(),
      checkAvailability: vi.fn(),
      resolveWorkingDirectory: vi.fn(async () => null),
      setExtraWritableDirs: vi.fn(),
      destroy: vi.fn(),
    },
    skillsChangedListeners: new Set<() => void>(),
  })
)

vi.hoisted(() => {
  const storage = {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
    clear: () => undefined,
  }
  const windowMock: Record<string, unknown> = {
    electronAPI: undefined,
    localStorage: storage,
  }
  ;(globalThis as unknown as { window: Record<string, unknown>; localStorage: typeof storage }).window = windowMock
  ;(globalThis as unknown as { window: Record<string, unknown>; localStorage: typeof storage }).localStorage = storage
  return {}
})

// 让 mock 的 platform 跟随构建标志:移动端标志下真的走 platform.type === 'mobile',
// 这样「同一套修复在移动端构建下结论一致」才是被真正喂了不同输入的结论,而不是复读同一份 mock。
vi.mock('@/platform', () => {
  const mobileBuild = process.env.CHATBOX_BUILD_TARGET === 'mobile_app'
  return {
    default: {
      type: mobileBuild ? 'mobile' : 'web',
      getPlatform: vi.fn().mockResolvedValue(mobileBuild ? 'android' : 'darwin'),
      getVersion: vi.fn().mockResolvedValue('test-version'),
    },
  }
})

vi.mock('@/storage', () => {
  const values = new Map<string, unknown>()
  return {
    default: {
      getBlob: vi.fn().mockResolvedValue(null),
      setBlob: vi.fn().mockResolvedValue(undefined),
      getItem: vi.fn((key: string, initialValue: unknown) => Promise.resolve(values.get(key) ?? initialValue)),
      setItem: vi.fn((key: string, value: unknown) => {
        values.set(key, value)
        return Promise.resolve()
      }),
      setItemNow: vi.fn((key: string, value: unknown) => {
        values.set(key, value)
        return Promise.resolve()
      }),
    },
    StorageKey: { MyCopilots: 'myCopilots' },
  }
})

vi.mock('@/sandbox', () => ({
  createSandboxProvider: () => sandboxProviderMock,
}))

vi.mock('@/packages/mcp/controller', () => ({
  mcpController: {
    getAvailableTools: mcpToolsMock,
  },
}))

vi.mock('@/packages/skills/controller', () => ({
  subscribeSkillsChanged: (listener: () => void) => {
    skillsChangedListeners.add(listener)
    return () => skillsChangedListeners.delete(listener)
  },
  skillsController: {
    discoverSkills: discoverSkillsMock,
    loadSkill: vi.fn().mockResolvedValue({ metadata: {}, body: '# Skill instructions' }),
    installFromSandbox: vi.fn(),
  },
}))

vi.mock('@/stores/settingsStore', () => ({
  settingsStore: {
    getState: () => ({
      getSettings: getSettingsMock,
    }),
    setState: vi.fn(),
  },
}))

vi.mock('@/stores/settingActions', () => ({
  getExtensionSettings: () => ({
    webSearch: { provider: 'tavily' },
  }),
  getRemoteConfig: vi.fn().mockResolvedValue({}),
  isPro: () => true,
}))

vi.mock('@/packages/user-exec-approval', () => ({
  requestUserExecApproval: vi.fn(),
}))

// ---------------------------------------------------------------------------
// 真实被测代码
// ---------------------------------------------------------------------------

import { convertToOpenAICompatibleChatMessages } from '@ai-sdk/openai-compatible/internal'
import type { ModelInterface } from '@shared/models/types'
import type { SandboxProvider } from '@shared/sandbox-provider'
import {
  type Config,
  type Message,
  MessageRoleEnum,
  ModelProviderEnum,
  type Session,
  type SessionSettings,
  type Settings,
} from '@shared/types'
import type { ModelDependencies } from '@shared/types/adapters'
import { formatTimestampWithZone } from '@shared/utils/system-reminder'
import type { ModelMessage } from 'ai'
import { convertToLanguageModelPrompt, standardizePrompt } from 'ai/internal'
import { buildModelSystemPrompt } from '@/packages/model-calls/message-utils'
import { prepareAgentGenerationHarness } from '@/stores/session/agent-harness'
import { CHATBOX_BUILD_PLATFORM, CHATBOX_BUILD_TARGET } from '@/variables'

// ---------------------------------------------------------------------------
// 场景常量:全部固定,保证可复现
// ---------------------------------------------------------------------------

const MINUTE = 60_000
const MODEL_ID = 'deepseek-v4-flash'
/** 冻结的 UTC 偏移(分钟,东经为正):证据不随本机时区漂移。 */
const FROZEN_UTC_OFFSET_MINUTES = 480

const RUNTIME_NOW = Date.now()
/** 会话开始锚点(与旧证据里的 2026-09-19 18:00 UTC+08 同角色)。 */
const CAPTURED_AT = RUNTIME_NOW - 120 * MINUTE

const SESSION_SYSTEM_PROMPT = 'You are a helpful assistant. Answer concisely in Chinese.'
const USER_QUESTION_TEXT = '帮我把这段日志按时间排序,然后给出结论。'
const EARLIER_QUESTION_TEXT = '先看下这段日志的格式。'
const EARLIER_ANSWER_TEXT = '好的,我先读一下。'

/** chat 分支里 ON 会注入、OFF 一句都不该有的标记。 */
const CORE_MARKERS = [
  'Additional info for this conversation',
  '## Runtime',
  'Current model',
  'system-reminder',
] as const

/** 同样是「只应出现在 ON」的注入内容,作为补充证据。 */
const EXTRA_MARKERS = ['Conversation started', 'Session captured', 'Session context captured', 'Current date and time'] as const

const ALL_MARKERS: readonly string[] = [...CORE_MARKERS, ...EXTRA_MARKERS]

/**
 * ON 分支各自应当携带的最小标记集合。两条组装路径形状不同,不能共用一份:
 *   - chat 路径走 buildModelSystemPrompt,会带上 "Additional info for this conversation: "
 *     外壳,时间行是 "Conversation started: <锚点>"。
 *   - agent 路径由 agent-harness 自己拼 persona + instructions + runtime 块,没有那层
 *     外壳,时间行是 "Session context captured: <快照时刻>"。
 * 两者共同持有的是 ## Runtime / Current model / system-reminder 说明句。
 */
const CHAT_ON_REQUIRED_MARKERS = [
  'Additional info for this conversation',
  '## Runtime',
  'Current model',
  'system-reminder',
  'Conversation started',
] as const

const AGENT_ON_REQUIRED_MARKERS = [
  '## Runtime',
  'Current model',
  'system-reminder',
  'Session context captured',
] as const

// ---------------------------------------------------------------------------
// 小工具
// ---------------------------------------------------------------------------

function createMockModel(overrides?: Partial<ModelInterface>): ModelInterface {
  return {
    name: 'Test Model',
    modelId: MODEL_ID,
    isSupportToolUse: vi.fn().mockReturnValue(true),
    isSupportVision: vi.fn().mockReturnValue(true),
    isSupportSystemMessage: vi.fn().mockReturnValue(true),
    chat: vi.fn(),
    chatStream: vi.fn(),
    paint: vi.fn(),
    ...overrides,
  } as unknown as ModelInterface
}

function createModelDependencies(): ModelDependencies {
  return {
    request: { apiRequest: vi.fn(), fetchWithOptions: vi.fn() },
    storage: { saveImage: vi.fn(), getImage: vi.fn() },
    sentry: { captureException: vi.fn(), withScope: vi.fn() },
    getRemoteConfig: vi.fn(),
  }
}

function createSession(): Session {
  return {
    id: 'session-1',
    name: 'Prompt assembly evidence session',
    type: 'chat',
    messages: [],
    threads: [],
    messageForksHash: {},
  } as unknown as Session
}

/**
 * 固定的 3 轮对话:
 *   msg-1 user      RUNTIME_NOW-90min   (会话首条 → 时间锚点)
 *   msg-2 assistant RUNTIME_NOW-89min
 *   msg-3 user      RUNTIME_NOW- 1min   (与上一轮相隔 88min > 30min → 触发时间提醒)
 * 前面再放一条会话级 system prompt,复现旧证据里「system prompt + 追加指令」的形状。
 */
function buildScenarioMessages(): Message[] {
  return [
    {
      id: 'msg-sys',
      role: MessageRoleEnum.System,
      timestamp: CAPTURED_AT,
      contentParts: [{ type: 'text', text: SESSION_SYSTEM_PROMPT }],
    },
    {
      id: 'msg-1',
      role: MessageRoleEnum.User,
      timestamp: RUNTIME_NOW - 90 * MINUTE,
      contentParts: [{ type: 'text', text: EARLIER_QUESTION_TEXT }],
    },
    {
      id: 'msg-2',
      role: MessageRoleEnum.Assistant,
      timestamp: RUNTIME_NOW - 89 * MINUTE,
      contentParts: [{ type: 'text', text: EARLIER_ANSWER_TEXT }],
    },
    {
      id: 'msg-3',
      role: MessageRoleEnum.User,
      timestamp: RUNTIME_NOW - 1 * MINUTE,
      contentParts: [{ type: 'text', text: USER_QUESTION_TEXT }],
    },
  ] as Message[]
}

function cloneMessages(messages: Message[]): Message[] {
  return JSON.parse(JSON.stringify(messages)) as Message[]
}

/** 跑一次 streamText 在真正发请求前做的那套 prompt 转换。 */
async function toUpstreamMessages(coreMessages: ModelMessage[]) {
  const prompt = await convertToLanguageModelPrompt({
    prompt: await standardizePrompt({ messages: coreMessages }),
    supportedUrls: {},
    download: undefined,
  })
  return convertToOpenAICompatibleChatMessages(prompt)
}

// ---------------------------------------------------------------------------
// 渲染 / 归一化 / 比较
// ---------------------------------------------------------------------------

/** 把一条消息的 content 展开成「可读行」。文本原样展开,非文本部件退回 JSON。 */
function bodyLines(content: unknown): string[] {
  if (typeof content === 'string') return content.split('\n')
  if (Array.isArray(content)) {
    const lines: string[] = []
    for (const part of content) {
      const record = part as Record<string, unknown> | null
      if (record && record.type === 'text' && typeof record.text === 'string') {
        lines.push(...record.text.split('\n'))
      } else {
        lines.push(JSON.stringify(record))
      }
    }
    return lines
  }
  return [JSON.stringify(content)]
}

/** 旧证据同款方框渲染。 */
function renderMessages(title: string, messages: readonly unknown[]): string {
  const out: string[] = [title]
  for (const raw of messages) {
    const message = raw as Record<string, unknown>
    out.push(`┌── role: ${String(message.role ?? '?')}`)
    const extras: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(message)) {
      if (key !== 'role' && key !== 'content') extras[key] = value
    }
    for (const line of bodyLines(message.content)) out.push(`│ ${line}`)
    if (Object.keys(extras).length > 0) out.push(`│ (其他字段: ${JSON.stringify(extras)})`)
    out.push('└──')
    out.push('')
  }
  return out.join('\n')
}

const TIMESTAMP_RE = /\d{4}-\d{2}-\d{2} \d{2}:\d{2} \(UTC[+-]\d{2}:\d{2}\)/g

/** 规范化:把运行时刻相关的绝对时间戳抹平,其余字节原样保留。 */
function normalize(text: string): string {
  return text.replace(TIMESTAMP_RE, '<TS>')
}

/** 最严格的可比形态:归一化后的 canonical JSON。 */
function canonical(messages: readonly unknown[]): string {
  return normalize(JSON.stringify(messages, null, 2))
}

function presentMarkers(text: string): string[] {
  return ALL_MARKERS.filter((marker) => text.includes(marker))
}

function markerReport(markers: readonly string[]): string {
  const core = markers.filter((marker) => (CORE_MARKERS as readonly string[]).includes(marker))
  const extra = markers.filter((marker) => !(CORE_MARKERS as readonly string[]).includes(marker))
  if (markers.length === 0) return 'NONE(一个都没有)'
  const parts: string[] = []
  if (core.length > 0) parts.push(`必需标记 [${core.join(' | ')}]`)
  if (extra.length > 0) parts.push(`补充标记 [${extra.join(' | ')}]`)
  return parts.join(' + ')
}

/** ON 有、OFF 没有的非空行(集合差,不是 LCS —— 用于人工复核「被移除的是什么」)。 */
function removedLines(onText: string, offText: string): string[] {
  const offLines = new Set(offText.split('\n'))
  const seen = new Set<string>()
  const removed: string[] = []
  for (const line of onText.split('\n')) {
    if (line.trim() === '' || offLines.has(line) || seen.has(line)) continue
    seen.add(line)
    removed.push(line)
  }
  return removed
}

function addedLines(onText: string, offText: string): string[] {
  const onLines = new Set(onText.split('\n'))
  const seen = new Set<string>()
  const added: string[] = []
  for (const line of offText.split('\n')) {
    if (line.trim() === '' || onLines.has(line) || seen.has(line)) continue
    seen.add(line)
    added.push(line)
  }
  return added
}

// ---------------------------------------------------------------------------
// 组装 4 个 CASE
// ---------------------------------------------------------------------------

interface BuiltCase {
  label: string
  injectDefaultMetadata: boolean
  agentMode: boolean
  coreMessages: ModelMessage[]
  wireMessages: readonly unknown[]
  coreText: string
  wireText: string
  canonicalCore: string
  canonicalWire: string
}

async function buildCase(options: {
  label: string
  agentMode: boolean
  injectDefaultMetadata: boolean
  messages: Message[]
}): Promise<BuiltCase> {
  const prepared = await prepareAgentGenerationHarness({
    session: createSession(),
    settings: {
      provider: ModelProviderEnum.ChatboxAI,
      modelId: MODEL_ID,
      sessionPromptContextSnapshot: {
        version: 1,
        soul: '',
        memories: [{ id: 'm1', content: '用户偏好用中文交流', createdAt: CAPTURED_AT }],
        workspaceInstructions: '',
        workspaceDirectories: [],
        capturedAt: CAPTURED_AT,
        capturedUtcOffsetMinutes: FROZEN_UTC_OFFSET_MINUTES,
        scope: 'agent',
      },
    } as SessionSettings,
    globalSettings: { injectDefaultMetadata: options.injectDefaultMetadata } as Settings,
    configs: { uuid: 'config-1' } as Config,
    messages: cloneMessages(options.messages),
    targetMsgIx: 4,
    model: createMockModel(),
    dependencies: createModelDependencies(),
    webBrowsing: false,
    agentModeValue: options.agentMode ? 'on' : 'off',
    agentModeLocked: options.agentMode,
    agentModeSupported: true,
    signal: new AbortController().signal,
    sandboxProviderFactory: () => sandboxProviderMock as unknown as SandboxProvider,
    isPro: () => true,
  })

  const coreMessages = prepared.coreMessages
  const wireMessages = await toUpstreamMessages(coreMessages)

  return {
    label: options.label,
    injectDefaultMetadata: options.injectDefaultMetadata,
    agentMode: options.agentMode,
    coreMessages,
    wireMessages,
    coreText: renderMessages('--- [A] 内部 coreMessages (AI SDK ModelMessage[]) ---', coreMessages),
    wireText: renderMessages('--- [B] 上游线格式 (OpenAI-compatible wire messages, 模型真正看到的东西) ---', wireMessages),
    canonicalCore: canonical(coreMessages),
    canonicalWire: canonical(wireMessages),
  }
}

// ---------------------------------------------------------------------------
// 主用例
// ---------------------------------------------------------------------------

test('dump prompt assembly evidence for chat/agent x injectDefaultMetadata ON/OFF', async () => {
  vi.clearAllMocks()
  sandboxProviderMock.checkAvailability.mockResolvedValue({ available: true })
  sandboxProviderMock.init.mockResolvedValue({ success: true })
  sandboxProviderMock.exec.mockResolvedValue({ exitCode: 0, stdout: '', stderr: '' })
  sandboxProviderMock.copyBlobIn.mockResolvedValue({ success: true })
  mcpToolsMock.mockReturnValue({})
  discoverSkillsMock.mockResolvedValue([{ name: 'analysis', description: 'Analyze files' }])
  getSettingsMock.mockReturnValue({ skills: { enabledSkillNames: ['analysis'] } })

  const scenario = buildScenarioMessages()

  const cases: BuiltCase[] = [
    await buildCase({
      label: 'CASE: chat mode, setting ON (默认)',
      agentMode: false,
      injectDefaultMetadata: true,
      messages: scenario,
    }),
    await buildCase({
      label: 'CASE: chat mode, setting OFF (开关关闭)',
      agentMode: false,
      injectDefaultMetadata: false,
      messages: scenario,
    }),
    await buildCase({
      label: 'CASE: agent mode, setting ON',
      agentMode: true,
      injectDefaultMetadata: true,
      messages: scenario,
    }),
    await buildCase({
      label: 'CASE: agent mode, setting OFF (开关关闭)',
      agentMode: true,
      injectDefaultMetadata: false,
      messages: scenario,
    }),
  ]

  const byLabel = (agentMode: boolean, inject: boolean) =>
    cases.find((item) => item.agentMode === agentMode && item.injectDefaultMetadata === inject) as BuiltCase

  const chatOn = byLabel(false, true)
  const chatOff = byLabel(false, false)
  const agentOn = byLabel(true, true)
  const agentOff = byLabel(true, false)

  // ---- 叶子函数直测:buildModelSystemPrompt ----
  const leafOptions = {
    conversationStartedAt: CAPTURED_AT,
    conversationStartUtcOffsetMinutes: FROZEN_UTC_OFFSET_MINUTES,
  }
  const leafOn = buildModelSystemPrompt(MODEL_ID, 'CALLER_INSTRUCTIONS_ONLY', leafOptions)
  const leafOff = buildModelSystemPrompt(MODEL_ID, 'CALLER_INSTRUCTIONS_ONLY', {
    ...leafOptions,
    includeDefaultMetadata: false,
  })

  // ---- 规范性自检:快照没有被重新捕获(否则整个证据会随运行时刻漂移) ----
  const frozenLine = `Conversation started: ${formatTimestampWithZone(CAPTURED_AT, FROZEN_UTC_OFFSET_MINUTES)}`
  const snapshotReused = leafOn.includes(frozenLine) && chatOn.canonicalCore.includes(normalize(frozenLine))

  // ---- 结论 ----
  const chatCoreIdentical = chatOn.canonicalCore === chatOff.canonicalCore
  const chatWireIdentical = chatOn.canonicalWire === chatOff.canonicalWire
  const agentCoreIdentical = agentOn.canonicalCore === agentOff.canonicalCore
  const agentWireIdentical = agentOn.canonicalWire === agentOff.canonicalWire

  const chatOnMarkers = presentMarkers(chatOn.coreText + chatOn.wireText)
  const chatOffMarkers = presentMarkers(chatOff.coreText + chatOff.wireText)
  const agentOnMarkers = presentMarkers(agentOn.coreText + agentOn.wireText)
  const agentOffMarkers = presentMarkers(agentOff.coreText + agentOff.wireText)

  const flagLabel = CHATBOX_BUILD_TARGET === 'mobile_app' || CHATBOX_BUILD_PLATFORM === 'android' ? 'android' : 'desktop'
  const outFile = path.resolve(process.cwd(), `.tools/evidence/prompt-assembly-before-after-${flagLabel}.txt`)

  // ---- 组装证据文本 ----
  const lines: string[] = []
  const push = (...values: string[]) => lines.push(...values)

  push('================================================================================')
  push('「注入默认元数据」(injectDefaultMetadata) 开关 ON/OFF 请求组装证据')
  push('上游 issue: chatboxai/chatbox#3929(开关是死代码,ON/OFF 逐字节相同)')
  push('本仓库修复点: message-utils.ts buildModelSystemPrompt + agent-harness.ts 三处门控')
  push('生成脚本: .tools/tooling/dump-prompt-assembly.ts(真实代码,非手写字符串)')
  push('================================================================================')
  push('')
  push(`生成时间        : ${new Date().toISOString()}`)
  push(`构建标志        : CHATBOX_BUILD_TARGET=${CHATBOX_BUILD_TARGET}  CHATBOX_BUILD_PLATFORM=${CHATBOX_BUILD_PLATFORM}`)
  push(`证据文件名后缀  : ${flagLabel}`)
  push(`mock platform   : type=${process.env.CHATBOX_BUILD_TARGET === 'mobile_app' ? 'mobile' : 'web'}`)
  push(`模型            : ${MODEL_ID}`)
  push(`冻结的快照时间  : ${CAPTURED_AT} (${frozenLine.replace('Conversation started: ', '')})`)
  push(`冻结 UTC 偏移   : ${FROZEN_UTC_OFFSET_MINUTES} 分钟`)
  push(`会话开始锚点复用: ${snapshotReused ? 'OK(证明时间戳未随运行时刻漂移)' : 'NO(快照被重新捕获 → 证据会漂移!)'}`)
  push('')
  push('场景消息(4 条):')
  for (const message of scenario) {
    const text = bodyLines(message.contentParts)[0] ?? ''
    push(`  - ${message.id}  role=${message.role}  ts=RUNTIME_NOW${message.timestamp === CAPTURED_AT ? '-120min(与快照同刻)' : ''}`)
    push(`      "${text}"`)
  }
  push('')
  push('归一化规则: 把 "YYYY-MM-DD HH:mm (UTC+HH:MM)" 形式的绝对时间戳替换成 <TS>,其余字节原样比较。')
  push('')

  push('################################################################################')
  push('# 结论汇总')
  push('################################################################################')
  push('')
  push(`chat      模式: ON vs OFF identical (canonical JSON, 归一化): ${chatCoreIdentical}`)
  push(`chat      模式: ON vs OFF identical (上游线格式, 归一化)    : ${chatWireIdentical}`)
  push(`agent     模式: ON vs OFF identical (canonical JSON, 归一化): ${agentCoreIdentical}`)
  push(`agent     模式: ON vs OFF identical (上游线格式, 归一化)    : ${agentWireIdentical}`)
  push('')
  push(`chat      模式 ON  含注入标记: ${markerReport(chatOnMarkers)}`)
  push(`chat      模式 OFF 含注入标记: ${markerReport(chatOffMarkers)}`)
  push(`agent     模式 ON  含注入标记: ${markerReport(agentOnMarkers)}`)
  push(`agent     模式 OFF 含注入标记: ${markerReport(agentOffMarkers)}`)
  push('')
  push('读法:')
  push('  * identical 必须是 false —— 上游 bug 时它是 true(开关按下去没反应)。')
  push('  * OFF 的标记必须是 NONE —— 否则说明开关仍然漏注入。')
  push('  * ON 的标记必须非空 —— 否则说明开关恒关,同样是坏掉的。')
  push('')
  push('叶子函数 buildModelSystemPrompt 直测:')
  push(`  ON  → ${JSON.stringify(leafOn)}`)
  push(`  OFF → ${JSON.stringify(leafOff)}`)
  push(`  OFF 原样返回 additionalInfo: ${leafOff === 'CALLER_INSTRUCTIONS_ONLY'}`)
  push(`  ON vs OFF identical: ${leafOn === leafOff}`)
  push('')

  for (const item of cases) {
    push('')
    push('==============================================================================')
    push(item.label)
    push(`  injectDefaultMetadata = ${item.injectDefaultMetadata}   agentMode = ${item.agentMode}`)
    push(`  buildTarget = ${CHATBOX_BUILD_TARGET}   buildPlatform = ${CHATBOX_BUILD_PLATFORM}`)
    push('==============================================================================')
    push('')
    push(item.coreText)
    push(item.wireText)
  }

  push('')
  push('################################################################################')
  push('# ON → OFF 到底移除了什么(非空行的集合差,便于人工复核)')
  push('################################################################################')

  for (const [name, on, off] of [
    ['chat 模式', chatOn, chatOff],
    ['agent 模式', agentOn, agentOff],
  ] as const) {
    const removed = removedLines(on.canonicalCore, off.canonicalCore)
    const added = addedLines(on.canonicalCore, off.canonicalCore)
    push('')
    push(`--- ${name} ---`)
    push(`ON 有 / OFF 没有的内容行(去重后 ${removed.length} 行):`)
    for (const line of removed) push(`  - ${line}`)
    push(`OFF 新增的内容行(去重后 ${added.length} 行):`)
    for (const line of added) push(`  + ${line}`)
  }

  push('')
  push('################################################################################')
  push('# 原始(未归一化)canonical JSON —— 供逐字节复核')
  push('################################################################################')
  for (const item of cases) {
    push('')
    push(`--- ${item.label} ---`)
    push('')
    push('coreMessages:')
    push(item.canonicalCore)
    push('')
    push('wireMessages:')
    push(item.canonicalWire)
  }
  push('')

  fs.mkdirSync(path.dirname(outFile), { recursive: true })
  fs.writeFileSync(outFile, `${lines.join('\n')}\n`, 'utf8')

  // ---- 控制台摘要 ----
  console.log(`\n[dump-prompt-assembly] 证据已写出: ${outFile}`)
  console.log(`[dump-prompt-assembly] flag=${flagLabel} target=${CHATBOX_BUILD_TARGET} platform=${CHATBOX_BUILD_PLATFORM}`)
  console.log(`[dump-prompt-assembly] chat  ON vs OFF identical: ${chatCoreIdentical} (wire: ${chatWireIdentical})`)
  console.log(`[dump-prompt-assembly] agent ON vs OFF identical: ${agentCoreIdentical} (wire: ${agentWireIdentical})`)
  console.log(`[dump-prompt-assembly] chat  OFF markers: ${markerReport(chatOffMarkers)}`)
  console.log(`[dump-prompt-assembly] agent OFF markers: ${markerReport(agentOffMarkers)}`)
  console.log(`[dump-prompt-assembly] chat  ON  markers: ${markerReport(chatOnMarkers)}`)
  console.log(`[dump-prompt-assembly] agent ON  markers: ${markerReport(agentOnMarkers)}`)
  console.log(`[dump-prompt-assembly] leaf ON vs OFF identical: ${leafOn === leafOff}, leaf OFF verbatim: ${leafOff === 'CALLER_INSTRUCTIONS_ONLY'}`)

  // -------------------------------------------------------------------------
  // 硬断言:开关必须是「活的」
  // -------------------------------------------------------------------------

  // 0) 前提:快照真的被复用,证据不会随运行时刻漂移。
  expect(snapshotReused).toBe(true)

  // 1) 修复的核心效果:ON 与 OFF 组装的请求必须不同(上游 bug 时这里是 true)。
  expect(chatCoreIdentical).toBe(false)
  expect(chatWireIdentical).toBe(false)
  expect(agentCoreIdentical).toBe(false)
  expect(agentWireIdentical).toBe(false)

  // 2) OFF 必须一个注入标记都不含 —— coreMessages 与上游线格式都不能有。
  for (const marker of ALL_MARKERS) {
    expect(chatOff.coreText).not.toContain(marker)
    expect(chatOff.wireText).not.toContain(marker)
    expect(agentOff.coreText).not.toContain(marker)
    expect(agentOff.wireText).not.toContain(marker)
  }
  expect(chatOffMarkers).toEqual([])
  expect(agentOffMarkers).toEqual([])

  // 3) ON 必须确实含注入内容(否则开关恒关,同样是坏的)。
  //    两条路径所需标记不同,理由见 CHAT_ON_REQUIRED_MARKERS / AGENT_ON_REQUIRED_MARKERS 注释。
  expect(chatOnMarkers).toEqual(expect.arrayContaining([...CHAT_ON_REQUIRED_MARKERS]))
  expect(agentOnMarkers).toEqual(expect.arrayContaining([...AGENT_ON_REQUIRED_MARKERS]))
  // agent 模式不注入 chat 路径那层外壳文本(它有自己的 persona/system 组装)。
  expect(agentOnMarkers).not.toContain('Additional info for this conversation')

  // 4) OFF 不能连调用方自己的指令和用户提问一起删掉。
  for (const text of [chatOff.coreText, chatOff.wireText, agentOff.coreText, agentOff.wireText]) {
    expect(text).toContain(USER_QUESTION_TEXT)
  }
  expect(chatOff.coreText).toContain(SESSION_SYSTEM_PROMPT)
  // chat 模式 OFF:system prompt = 调用方指令原文(无外壳、无 Runtime、无说明句)。
  expect(chatOff.canonicalCore).toContain('## Response Language')

  // 5) 叶子函数:OFF 原样返回,ON 包壳。
  expect(leafOff).toBe('CALLER_INSTRUCTIONS_ONLY')
  expect(leafOn).not.toBe(leafOff)
  expect(leafOn).toContain('Additional info for this conversation')
  expect(leafOn).toContain('## Runtime')
  expect(leafOff).not.toContain('Additional info for this conversation')
  expect(leafOff).not.toContain('## Runtime')
  expect(leafOff).not.toContain('system-reminder')
})
