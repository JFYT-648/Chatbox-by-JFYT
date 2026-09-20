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

export interface DeepLinkTarget {
  /** The first path segment, i.e. what `://` names on a special scheme. */
  host: string
  /** The remainder, always starting with `/`; `''` when there is no remainder. */
  path: string
  searchParams: URLSearchParams
}

/**
 * Splits a deep link into host / path / query without relying on `URL.hostname`.
 *
 * Why not just use `new URL()`: for a *non-special* scheme (anything the URL
 * standard does not know, which includes our own), the parser does not treat the
 * part after `://` as an authority. Measured on Android WebView 124 the two
 * runtimes disagree on the same input:
 *
 *     jfyt-chatbox://provider/import?config=x
 *       Android WebView : hostname=''  pathname='//provider/import'
 *       Node            : hostname='provider'  pathname='/import'
 *
 * `http://provider/import` parses identically on both, which is what pins the
 * difference to the scheme being non-special rather than to either runtime being
 * wrong. Code that tested `hostname === 'provider'` therefore matched on desktop
 * and never matched on Android, and the link fell through to "unhandled" — a
 * silent failure, because the app was launched correctly and only the routing
 * was skipped.
 *
 * Parsing the path by hand sidesteps the whole question and behaves the same
 * everywhere. Returns null for input that is not a deep link for this app.
 */
export function parseDeepLinkTarget(link: string): DeepLinkTarget | null {
  const normalized = normalizeDeepLink(link)
  const schemePrefix = prefixFor(DEEP_LINK_SCHEME)
  if (!normalized.startsWith(schemePrefix)) {
    return null
  }

  const rest = normalized.slice(schemePrefix.length)
  // Drop a query/fragment before splitting, but keep it for URLSearchParams.
  const queryStart = rest.search(/[?#]/)
  const pathPart = queryStart === -1 ? rest : rest.slice(0, queryStart)
  const queryPart = queryStart === -1 ? '' : rest.slice(queryStart)

  const segments = pathPart.split('/').filter((segment) => segment.length > 0)
  const [host = '', ...tail] = segments

  return {
    host,
    path: tail.length > 0 ? `/${tail.join('/')}` : '',
    searchParams: new URLSearchParams(queryPart.replace(/^[?#]/, '')),
  }
}
