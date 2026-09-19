import type { SkillMetadata } from '@shared/types/skills'
import * as chatboxProductInfo from './chatbox-product-info'
import * as dataAnalysis from './data-analysis'
import * as frontendDesign from './frontend-design'
import * as vibedrop from './vibedrop'

/**
 * BuiltinSeed: skills bundled with the client, used as the first-run seed and as
 * the offline fallback. `ensureBuiltinSeeded` writes them into the local snapshot
 * directory (userData/builtin-skills). Remote sync is off in this build, so this
 * list is the whole built-in skill set.
 *
 * `chatbox-product-info` keeps its upstream name — settings default it on and
 * `tools-builder` uses its presence as the gate for the `chatbox_cli` toolset —
 * but now covers only the local half (settings inspection, conversation history,
 * image generation). Its upstream-facing content pointed at
 * chatboxai.app/llms.txt and chatboxai.app/pricing.md and taught Chatbox AI
 * subscriptions, quota, and licensing, none of which exist here.
 */
export interface BuiltinSeed {
  metadata: SkillMetadata
  body: string
  version: number
}

export const builtinSkills: BuiltinSeed[] = [
  { metadata: dataAnalysis.metadata, body: dataAnalysis.body, version: 1 },
  { metadata: chatboxProductInfo.metadata, body: chatboxProductInfo.body, version: 5 },
  { metadata: vibedrop.metadata, body: vibedrop.body, version: 1 },
  { metadata: frontendDesign.metadata, body: frontendDesign.body, version: 1 },
]
