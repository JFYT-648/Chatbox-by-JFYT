/**
 * Reports console output and uncaught errors captured by the page, plus the
 * script tags that actually loaded. Used to diagnose a build that never mounts.
 */
;(() => {
  const scripts = Array.from(document.querySelectorAll('script'))
    .map((s) => ({ src: s.getAttribute('src'), type: s.getAttribute('type'), inline: !s.getAttribute('src') }))
  const links = Array.from(document.querySelectorAll('link[rel]')).map((l) => ({
    rel: l.getAttribute('rel'),
    href: l.getAttribute('href'),
  }))
  return {
    scriptCount: scripts.length,
    scripts: scripts.slice(0, 12),
    links: links.slice(0, 12),
    // Anything the app wrote into the document before it failed.
    bodyHtmlHead: document.body.innerHTML.slice(0, 1200),
    hasModuleScript: scripts.some((s) => s.type === 'module'),
    performanceResources: performance
      .getEntriesByType('resource')
      .map((r) => ({ name: r.name.replace(location.origin, ''), size: r.transferSize, dur: Math.round(r.duration) }))
      .slice(0, 20),
  }
})()
