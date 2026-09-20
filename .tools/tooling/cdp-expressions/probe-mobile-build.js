/**
 * Mobile-build verification probe (read-only).
 *
 * Answers, from the live DOM of the built Android bundle rather than from source:
 * which platform the renderer resolved to, whether the Capacitor stub was seen,
 * whether the app finished initialising, and which navigation surfaces exist.
 *
 * Run through cdp-eval.mjs against the harness in serve-mobile-build.mjs.
 */
;(() => {
  const cap = window.Capacitor
  const calls = window.__CAP_CALLS__ || []

  const text = (el) => (el ? (el.innerText || el.textContent || '').trim() : null)
  const visible = (el) => {
    if (!el) return false
    const style = window.getComputedStyle(el)
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0
  }

  const root = document.getElementById('root')
  const splash = document.querySelector('.splash-screen')

  return {
    location: window.location.href,
    title: document.title,

    capacitor: {
      present: !!cap,
      stub: !!window.__CAP_STUB__,
      platform: cap && cap.getPlatform ? cap.getPlatform() : null,
      isNativePlatform: cap && cap.isNativePlatform ? cap.isNativePlatform() : null,
    },

    viewport: {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      devicePixelRatio: window.devicePixelRatio,
      coarsePointer: window.matchMedia('(pointer: coarse)').matches,
    },

    startup: {
      rootChildCount: root ? root.childElementCount : -1,
      rootRenderedHtmlLength: root ? root.innerHTML.length : -1,
      splashStillPresent: !!splash,
      splashVisible: visible(splash),
      // The renderer's own startup errors surface here.
      bodyTextSample: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 400),
    },

    pluginCalls: calls.map((c) => c.plugin + '.' + c.method),

    // Navigation / settings surfaces that the Chatbox AI removal touched.
    surfaces: {
      navItems: Array.from(document.querySelectorAll('button,a,[role="button"],[role="menuitem"]'))
        .map(text)
        .filter((t) => t && t.length && t.length < 40)
        .slice(0, 60),
      hasChatboxAiText: /Chatbox AI|chatbox-ai/i.test(document.body.innerText || ''),
      hasUpgradeCta: /Upgrade|升级|Subscribe|订阅|Buy|购买|Trial|试用|Sign in to|登录以/i.test(
        document.body.innerText || ''
      ),
      anchors: Array.from(document.querySelectorAll('a[href]'))
        .map((a) => a.getAttribute('href'))
        .filter((h) => h && /^https?:/i.test(h)),
    },
  }
})()
