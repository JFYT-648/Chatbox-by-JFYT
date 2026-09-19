import { describe, expect, it } from 'vitest'
import {
  DEEP_LINK_DEV_SCHEME,
  DEEP_LINK_SCHEME,
  DEEP_LINK_SCHEMES,
  isDeepLinkUrl,
  normalizeDeepLink,
} from './deep-link'

describe('deep-link scheme', () => {
  it('uses schemes that are valid per RFC 3986', () => {
    // app.setAsDefaultProtocolClient writes HKCU\Software\Classes\<scheme>, and the
    // URL parser downstream rejects anything outside this character set.
    for (const scheme of DEEP_LINK_SCHEMES) {
      expect(scheme).toMatch(/^[a-zA-Z][a-zA-Z0-9+.-]*$/)
    }
  })

  // A half-changed scheme is silent: registration and parsing would simply stop
  // matching and deep links would do nothing, with no error anywhere.
  it('keeps the dev and release schemes distinct', () => {
    expect(DEEP_LINK_SCHEME).not.toBe(DEEP_LINK_DEV_SCHEME)
  })

  it('recognizes both scheme variants as deep links', () => {
    expect(isDeepLinkUrl(`${DEEP_LINK_SCHEME}://provider/import?config=x`)).toBe(true)
    expect(isDeepLinkUrl(`${DEEP_LINK_DEV_SCHEME}://provider/import?config=x`)).toBe(true)
  })

  it('rejects the upstream scheme and unrelated arguments', () => {
    // The upstream Chatbox owns `chatbox://`; this build must not claim its links.
    expect(isDeepLinkUrl('chatbox://provider/import?config=x')).toBe(false)
    expect(isDeepLinkUrl('chatbox-dev://provider/import?config=x')).toBe(false)
    expect(isDeepLinkUrl('--quit-for-install')).toBe(false)
    expect(isDeepLinkUrl('/path/to/exe')).toBe(false)
    expect(isDeepLinkUrl('')).toBe(false)
  })

  it('normalizes the dev scheme to the release scheme and leaves the rest alone', () => {
    expect(normalizeDeepLink(`${DEEP_LINK_DEV_SCHEME}://mcp/install?server=y`)).toBe(
      `${DEEP_LINK_SCHEME}://mcp/install?server=y`
    )
    expect(normalizeDeepLink(`${DEEP_LINK_SCHEME}://mcp/install?server=y`)).toBe(
      `${DEEP_LINK_SCHEME}://mcp/install?server=y`
    )
  })

  it('does not rewrite a scheme that merely contains the dev scheme as a prefix', () => {
    // Guards against an unanchored replace turning `x-jfyt-chatbox-dev://` into a
    // valid-looking link.
    const other = `x-${DEEP_LINK_DEV_SCHEME}://mcp/install`
    expect(normalizeDeepLink(other)).toBe(other)
    expect(isDeepLinkUrl(other)).toBe(false)
  })

  it('leaves the SOUL virtual path untouched', () => {
    // `chatbox://SOUL.md` is an in-app virtual path, not an OS deep link.
    expect(isDeepLinkUrl('chatbox://SOUL.md')).toBe(false)
    expect(normalizeDeepLink('chatbox://SOUL.md')).toBe('chatbox://SOUL.md')
  })
})
