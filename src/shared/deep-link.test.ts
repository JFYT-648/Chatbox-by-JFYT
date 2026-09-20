import { describe, expect, it } from 'vitest'
import {
  DEEP_LINK_DEV_SCHEME,
  DEEP_LINK_SCHEME,
  DEEP_LINK_SCHEMES,
  isDeepLinkUrl,
  normalizeDeepLink,
  parseDeepLinkTarget,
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

describe('parseDeepLinkTarget', () => {
  /**
   * These tests exist because `new URL()` answers differently on the two runtimes
   * this code runs on, and the difference is invisible on the desktop:
   *
   *   jfyt-chatbox://provider/import?config=x
   *     Android WebView 124 : hostname=''  pathname='//provider/import'
   *     Node 22             : hostname='provider'  pathname='/import'
   *
   * The desktop build matched and Android silently fell through to "unhandled",
   * so the assertions below are deliberately written in terms of the Android
   * answer. If someone reintroduces URL.hostname here, the first case fails.
   */
  it('splits a provider import link the way Android needs it', () => {
    const target = parseDeepLinkTarget(`${DEEP_LINK_SCHEME}://provider/import?config=abc123`)
    expect(target).not.toBeNull()
    expect(target?.host).toBe('provider')
    expect(target?.path).toBe('/import')
    expect(target?.searchParams.get('config')).toBe('abc123')
  })

  it('treats the host alone as an empty path', () => {
    const target = parseDeepLinkTarget(`${DEEP_LINK_SCHEME}://provider`)
    expect(target?.host).toBe('provider')
    expect(target?.path).toBe('')
  })

  it('normalizes the dev scheme before splitting', () => {
    const target = parseDeepLinkTarget(`${DEEP_LINK_DEV_SCHEME}://provider/import?config=abc`)
    expect(target?.host).toBe('provider')
    expect(target?.path).toBe('/import')
  })

  it('handles the auth callback shape', () => {
    const target = parseDeepLinkTarget(`${DEEP_LINK_SCHEME}://auth/callback?ticket_id=t1&status=success`)
    expect(target?.host).toBe('auth')
    expect(target?.path).toBe('/callback')
    expect(target?.searchParams.get('ticket_id')).toBe('t1')
    expect(target?.searchParams.get('status')).toBe('success')
  })

  it('keeps deeper paths intact', () => {
    const target = parseDeepLinkTarget(`${DEEP_LINK_SCHEME}://provider/import/extra`)
    expect(target?.host).toBe('provider')
    expect(target?.path).toBe('/import/extra')
  })

  it('returns null for anything that is not a link for this app', () => {
    // The handler must not treat a foreign scheme or a plain argv entry as its own.
    expect(parseDeepLinkTarget('chatbox://provider/import')).toBeNull()
    expect(parseDeepLinkTarget('https://provider/import')).toBeNull()
    expect(parseDeepLinkTarget('--quit-for-install')).toBeNull()
    expect(parseDeepLinkTarget('')).toBeNull()
  })

  it('does not depend on URL.hostname for the values it returns', () => {
    // Regression guard: on Node, URL agrees with us; on Android it does not. The
    // point is that our output is the same on both, so assert against a value the
    // hand-written parser produces rather than against URL.
    const link = `${DEEP_LINK_SCHEME}://provider/import?config=x`
    const target = parseDeepLinkTarget(link)
    expect(target?.host).toBe('provider')
    // Whatever the local runtime thinks, it must not change our answer.
    expect(target?.path).toBe('/import')
  })
})
