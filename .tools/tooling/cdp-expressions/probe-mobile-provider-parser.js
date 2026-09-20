/**
 * Reads the provider list and the document-parser default from the live Android
 * build.
 *
 * Two removals have to be confirmed in the UI rather than in source:
 *
 *   - Chatbox AI must not be selectable. `isProviderDisabled` hides it in
 *     useProviders.ts, but the settings navigation and provider route both render
 *     their own lists, so the rendered list is what counts.
 *   - The document parser must default to the local parser. Upstream defaulted
 *     non-desktop hosts to the hosted `chatbox-ai` parser, which this build removes;
 *     that default was changed in packages/chatbox-core, and this proves the change
 *     reached the UI on a mobile build.
 *
 * Navigation is driven by clicking the app's own navigation entries, because
 * TanStack Router ignores scripted history changes.
 */
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

  const clickByText = (needle) => {
    const nodes = Array.from(document.querySelectorAll('a, button, [role="button"], [data-testid]'))
    const hit =
      nodes.find((n) => ((n.innerText || '').trim() === needle)) ||
      nodes.find((n) => ((n.innerText || '').trim().includes(needle)))
    if (!hit) return false
    hit.click()
    return true
  }

  const readBody = () => (document.body.innerText || '').replace(/\s+/g, ' ')

  const out = { steps: [] }

  // Open settings (icon-only control, identified by test id).
  const trigger = document.querySelector('[data-testid="settings-trigger"]')
  if (trigger) {
    trigger.click()
    await sleep(2000)
  }
  out.steps.push({ step: 'settings open', path: location.pathname })

  // --- Provider list ---------------------------------------------------------
  const wentProvider = clickByText('模型提供方')
  await sleep(2000)
  const providerText = readBody()
  out.providerScreen = {
    navigated: wentProvider,
    path: location.pathname,
    mentionsChatboxAI: /chatbox ai/i.test(providerText),
    mentionsChatboxAiId: /chatbox-ai/i.test(providerText),
    textExcerpt: providerText.slice(0, 600),
    providerNames: Array.from(document.querySelectorAll('*'))
      .filter((n) => n.children.length === 0 && (n.innerText || '').trim().length > 1 && (n.innerText || '').trim().length < 28)
      .map((n) => n.innerText.trim())
      .filter((t, i, a) => a.indexOf(t) === i)
      .slice(0, 60),
  }

  // --- Document parser -------------------------------------------------------
  const backToSettings = document.querySelector('[data-testid="settings-trigger"]')
  if (backToSettings) {
    backToSettings.click()
    await sleep(1500)
  }
  const wentParser = clickByText('文档解析器')
  await sleep(2000)
  const parserText = readBody()
  out.parserScreen = {
    navigated: wentParser,
    path: location.pathname,
    mentionsChatboxAI: /chatbox ai/i.test(parserText),
    textExcerpt: parserText.slice(0, 700),
    selectedRadioLabels: Array.from(document.querySelectorAll('input[type="radio"], [role="radio"]'))
      .map((n) => {
        const label = n.closest('label') || n.parentElement
        return {
          checked: n.checked === true || n.getAttribute('aria-checked') === 'true',
          label: label ? (label.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 60) : null,
        }
      })
      .filter((r) => r.label),
  }

  return out
})()
