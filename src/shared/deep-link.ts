/**
 * OS deep-link scheme for this build.
 *
 * Upstream used `chatbox://` (and `chatbox-dev://` in development). On Windows
 * `app.setAsDefaultProtocolClient` writes `HKCU\Software\Classes\<scheme>`, so the
 * official Chatbox and this build would have fought over the same registration —
 * whichever was installed last would win. This build claims its own scheme.
 *
 * This is NOT the same thing as `chatbox://SOUL.md` in `SOUL_VIRTUAL_PATH`: that
 * is an in-app virtual path the agent file tools resolve, never parsed as a URL by
 * the OS, and it must stay as it is.
 *
 * Keep the scheme to RFC 3986 scheme characters (letters, digits, `+`, `-`, `.`).
 */
export const DEEP_LINK_SCHEME = 'jfyt-chatbox'

/** Development variant, so a dev run does not steal the packaged app's handler. */
export const DEEP_LINK_DEV_SCHEME = 'jfyt-chatbox-dev'

export const DEEP_LINK_SCHEMES = [DEEP_LINK_SCHEME, DEEP_LINK_DEV_SCHEME] as const

function prefixFor(scheme: string): string {
  return `${scheme}://`
}

/** True when the string is a deep link for this app in either scheme variant. */
export function isDeepLinkUrl(value: string): boolean {
  return DEEP_LINK_SCHEMES.some((scheme) => value.startsWith(prefixFor(scheme)))
}

/**
 * Rewrites the development scheme to the canonical one so downstream handlers
 * only ever parse a single scheme.
 */
export function normalizeDeepLink(link: string): string {
  return link.replace(new RegExp(`^${DEEP_LINK_DEV_SCHEME}://`), prefixFor(DEEP_LINK_SCHEME))
}
