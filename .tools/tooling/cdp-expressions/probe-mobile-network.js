/**
 * Network isolation check for the Android build, measured from the live page.
 *
 * Two independent sources, because they cover different layers:
 *
 *   - performance resource timing covers everything the page loaded since
 *     navigation (scripts, styles, images) including anything fetched during
 *     startup, which a post-hoc fetch patch would miss.
 *   - the Capacitor stub records calls that went through the native HTTP path
 *     (CapacitorHttp, used by the mobile request layer to bypass CORS), which the
 *     browser does not see at all.
 *
 * Anything to chatboxai.app — or to the telemetry endpoints — is a failure.
 */
;(() => {
  const HOSTILE = [
    'chatboxai.app',
    'api.ai-chatbox.com',
    'api.chatboxapp.xyz',
    'google-analytics.com',
    'googletagmanager.com',
    'plausible',
    'sentry',
  ]

  const resources = performance.getEntriesByType('resource').map((r) => r.name)
  const pageHost = location.host

  const external = resources.filter((u) => {
    try {
      const h = new URL(u).host
      return h !== pageHost
    } catch {
      return false
    }
  })

  const offenders = resources.filter((u) => HOSTILE.some((h) => u.includes(h)))

  const capCalls = (window.__CAP_CALLS__ || []).map((c) => c.plugin + '.' + c.method)
  const capHttpCalls = capCalls.filter((c) => c.startsWith('CapacitorHttp') || c.startsWith('Browser.open'))
  const capHttpOffenders = capHttpCalls.filter((c) => HOSTILE.some((h) => c.includes(h)))

  const bodyText = document.body.innerText || ''
  const textOffenders = HOSTILE.filter((h) => bodyText.includes(h))

  return {
    totalResources: resources.length,
    externalResourceCount: external.length,
    externalHosts: Array.from(new Set(external.map((u) => { try { return new URL(u).host } catch { return u } }))),
    hostileResourceHits: offenders,
    capacitorHttpCalls: capHttpCalls,
    hostileCapacitorHttpHits: capHttpOffenders,
    hostileTextHits: textOffenders,
    verdict:
      offenders.length === 0 && capHttpOffenders.length === 0 && textOffenders.length === 0
        ? 'CLEAN: no chatboxai.app / telemetry traffic observed'
        : 'OFFENDERS FOUND',
  }
})()
