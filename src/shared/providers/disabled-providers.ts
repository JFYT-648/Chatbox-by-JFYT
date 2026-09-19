import { ModelProviderEnum } from '../types'

/**
 * First-party hosted providers this build ships without.
 *
 * Chatbox AI is a hosted service: selecting it, listing its models, or activating
 * a license all talk to chatboxai.app. This build is meant to run against
 * user-configured providers only, so its entry points are closed here rather than
 * by deleting the provider definition — model creation, migrations, and saved
 * sessions still resolve `chatbox-ai` by id, and removing the definition outright
 * would strand those.
 *
 * Re-enabling the provider is a one-line change to this list.
 */
const DISABLED_PROVIDER_IDS: readonly string[] = [ModelProviderEnum.ChatboxAI]

export function isProviderDisabled(providerId: string | undefined): boolean {
  return providerId !== undefined && DISABLED_PROVIDER_IDS.includes(providerId)
}
