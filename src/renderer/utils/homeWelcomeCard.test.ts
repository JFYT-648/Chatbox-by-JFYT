import { describe, expect, it } from 'vitest'

import { getHomeWelcomeCardMode } from './homeWelcomeCard'

describe('getHomeWelcomeCardMode', () => {
  it('returns "none" when providerCount > 0', () => {
    expect(
      getHomeWelcomeCardMode({
        providerCount: 1,
        isLoggedIn: false,
        hasLicense: false,
        hasExpiredLicense: false,
      })
    ).toBe('none')
  })

  it('returns "none" when hasLicense is true (even if not logged in)', () => {
    expect(
      getHomeWelcomeCardMode({
        providerCount: 0,
        isLoggedIn: false,
        hasLicense: true,
        hasExpiredLicense: false,
      })
    ).toBe('none')
  })

  it('returns "no-license" when logged in but no license and no providers', () => {
    expect(
      getHomeWelcomeCardMode({
        providerCount: 0,
        isLoggedIn: true,
        hasLicense: false,
        hasExpiredLicense: false,
      })
    ).toBe('no-license')
  })

  it('returns "expired-license" when logged in, no license, and hasExpiredLicense is true', () => {
    expect(
      getHomeWelcomeCardMode({
        providerCount: 0,
        isLoggedIn: true,
        hasLicense: false,
        hasExpiredLicense: true,
      })
    ).toBe('expired-license')
  })

  it('returns "login" when not logged in, no license, no providers', () => {
    expect(
      getHomeWelcomeCardMode({
        providerCount: 0,
        isLoggedIn: false,
        hasLicense: false,
        hasExpiredLicense: false,
      })
    ).toBe('login')
  })

  it('returns "none" during store review even when login card would otherwise show', () => {
    expect(
      getHomeWelcomeCardMode({
        providerCount: 0,
        isLoggedIn: false,
        hasLicense: false,
        hasExpiredLicense: false,
        hideForStoreReview: true,
      })
    ).toBe('none')
  })

  // This build ships without the hosted Chatbox AI provider, so the card has
  // nothing left to advertise: every mode of it pitches Chatbox AI sign-in or a
  // license, and two branches linked to the removed Chatbox AI settings page.
  it('returns "none" for every state when the Chatbox AI upsell is disabled', () => {
    const base = { providerCount: 0, hasLicense: false, hideChatboxAIUpsell: true }

    expect(getHomeWelcomeCardMode({ ...base, isLoggedIn: false, hasExpiredLicense: false })).toBe('none')
    expect(getHomeWelcomeCardMode({ ...base, isLoggedIn: true, hasExpiredLicense: false })).toBe('none')
    expect(getHomeWelcomeCardMode({ ...base, isLoggedIn: true, hasExpiredLicense: true })).toBe('none')
  })
})
