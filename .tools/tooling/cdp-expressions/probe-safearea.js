// Probe the live app's real layout numbers. Injected as a CDP expression inside
// the WebView of the running Android app; prints one JSON blob.
//
// The two questions it answers:
//   1) Are --mobile-safe-area-inset-* actually populated? (If they are 0, padding
//      that reads them is a no-op and the real fix is different.)
//   2) Does the WebView viewport shrink when the IME opens? (If not, the bottom
//      sheet can never resize and content under the keyboard is unreachable.)
;(function () {
  const cs = getComputedStyle(document.documentElement)
  const get = (n) => (cs.getPropertyValue(n) || '').trim()
  const safe = {
    top: get('--mobile-safe-area-inset-top'),
    bottom: get('--mobile-safe-area-inset-bottom'),
    left: get('--mobile-safe-area-inset-left'),
    right: get('--mobile-safe-area-inset-right'),
  }

  const appRoot = document.querySelector('#root')
  const shell = appRoot && appRoot.firstElementChild
  const titleBar = document.querySelector('.title-bar')

  // Walk up from the hamburger button to find every box that the header sits in,
  // so we can see where (if anywhere) a top inset is already applied.
  const btn = document.querySelector('.title-bar .controls')
  const chain = []
  for (let el = btn; el && el !== document.documentElement && chain.length < 8; el = el.parentElement) {
    const s = getComputedStyle(el)
    chain.push({
      tag: el.tagName.toLowerCase(),
      cls: (el.className && el.className.toString().slice(0, 90)) || '',
      rectTop: Math.round(el.getBoundingClientRect().top),
      h: Math.round(el.getBoundingClientRect().height),
      padTop: s.paddingTop,
      padBottom: s.paddingBottom,
    })
  }

  // Bottom of the viewport vs the last visible widget, to expose the inset gap.
  const disclaimer = document.querySelector('.disclaimer-safe-area')

  return JSON.stringify(
    {
      viewport: {
        innerHeight: window.innerHeight,
        innerWidth: window.innerWidth,
        vvHeight: window.visualViewport ? Math.round(window.visualViewport.height) : null,
        vvOffsetTop: window.visualViewport ? Math.round(window.visualViewport.offsetTop) : null,
        dpr: window.devicePixelRatio,
        screenH: window.screen.height,
      },
      safeAreaVars: safe,
      appRootExists: !!appRoot,
      appRootPad: appRoot ? getComputedStyle(appRoot).padding : null,
      shell: shell ? { tag: shell.tagName.toLowerCase(), cls: shell.className.toString().slice(0, 90), pad: getComputedStyle(shell).padding, rect: shell.getBoundingClientRect().toJSON() } : null,
      titleBar: titleBar ? { rect: titleBar.getBoundingClientRect().toJSON(), pad: getComputedStyle(titleBar).paddingTop } : null,
      hamburger: btn ? { rect: btn.getBoundingClientRect().toJSON(), visible: btn.getBoundingClientRect().top >= 0 } : null,
      ancestorChainFromHamburger: chain,
      disclaimer: disclaimer ? { rect: disclaimer.getBoundingClientRect().toJSON(), padBottom: getComputedStyle(disclaimer).paddingBottom } : null,
      bodyPad: getComputedStyle(document.body).padding,
      htmlPad: getComputedStyle(document.documentElement).padding,
      url: location.href,
    },
    null,
    2
  )
})()
