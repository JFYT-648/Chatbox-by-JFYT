import { isProviderDisabled } from '@shared/providers'
import { ModelProviderEnum } from '@shared/types'

export type HomeWelcomeCardMode = 'none' | 'login' | 'no-license' | 'expired-license'

/**
 * Whether the Chatbox AI upsell card is part of this build at all.
 *
 * Every mode of that card is a Chatbox AI sign-in or license pitch — it renders
 * "Login Chatbox AI", "Claim Free Plan", "View More Plans" and "View License
 * Details", and two of those branches navigate into the Chatbox AI settings page
 * this build does not ship. Derived from the single provider switch so the card
 * cannot outlive the provider it advertises.
 */
export const chatboxAIUpsellDisabled = isProviderDisabled(ModelProviderEnum.ChatboxAI)

export function getHomeWelcomeCardMode(params: {
  providerCount: number
  isLoggedIn: boolean
  hasLicense: boolean
  hasExpiredLicense: boolean
  hideForStoreReview?: boolean
  hideChatboxAIUpsell?: boolean
}): HomeWelcomeCardMode {
  const { providerCount, isLoggedIn, hasLicense, hasExpiredLicense, hideForStoreReview, hideChatboxAIUpsell } = params

  if (hideForStoreReview || hideChatboxAIUpsell) {
    return 'none'
  }

  if (providerCount > 0 || hasLicense) {
    return 'none'
  }

  if (isLoggedIn) {
    return hasExpiredLicense ? 'expired-license' : 'no-license'
  }

  return 'login'
}
