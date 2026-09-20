/**
 * Enumerates every interactive element on the current screen.
 *
 * Used to locate the settings affordance on the mobile layout, where it is not the
 * desktop sidebar entry the Windows work targeted. Also reports the current route
 * so a failed navigation is obvious.
 */
;(() => {
  const els = Array.from(
    document.querySelectorAll('button, a, [role="button"], [role="tab"], [role="menuitem"], [aria-label], [title]')
  )
  const describe = (n) => {
    const r = n.getBoundingClientRect()
    return {
      tag: n.tagName.toLowerCase(),
      text: (n.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 40) || null,
      aria: n.getAttribute('aria-label') || null,
      title: n.getAttribute('title') || null,
      href: n.getAttribute('href') || null,
      cls: (n.className || '').toString().slice(0, 80) || null,
      rect: r.width && r.height ? `${Math.round(r.width)}x${Math.round(r.height)}@${Math.round(r.x)},${Math.round(r.y)}` : null,
    }
  }
  return {
    path: location.pathname,
    count: els.length,
    elements: els.map(describe).filter((d) => d.text || d.aria || d.title || d.href).slice(0, 60),
    // SVG-only icon buttons often carry no accessible text; list those separately by position.
    iconOnly: els.filter((n) => !(n.innerText || '').trim()).map(describe).slice(0, 25),
  }
})()
