/**
 * Reports the Capacitor stub trace: when the custom platform was assigned versus
 * when @capacitor/core read it, and what the platform resolved to at that moment.
 *
 * A "customPlatformRead: null" entry means core evaluated before the stub ran, and
 * every plugin then resolves its 'web' implementation.
 */
;(() => ({
  trace: window.__CAP_TRACE__ || [],
  customPlatformNow:
    window.CapacitorCustomPlatform && window.CapacitorCustomPlatform.name,
  capPlatform: window.Capacitor && window.Capacitor.getPlatform && window.Capacitor.getPlatform(),
  callCount: (window.__CAP_CALLS__ || []).length,
  calls: (window.__CAP_CALLS__ || []).map((c) => c.plugin + '.' + c.method).slice(0, 30),
}))()
