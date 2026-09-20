/**
 * Opens the settings screen on the Android build and reads its navigation.
 *
 * The control is `[data-testid="settings-trigger"]`, an icon-only ActionIcon in
 * Sidebar.tsx — no text and no aria-label, which is why text-based lookup found
 * nothing. It lives inside the sidebar, which is a SwipeableDrawer and therefore
 * closed on first paint, so the drawer has to be opened first.
 *
 * Assertion that matters: mcp / knowledge-base / skills / agent-mode are gated on
 * platform.isDesktopLike (src/renderer/utils/feature-flags.ts) and must be absent
 * from the Android settings navigation entirely.
 */
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const steps = []

  const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`)
  const describe = (el) =>
    el
      ? {
          tag: el.tagName.toLowerCase(),
          role: el.getAttribute('role'),
          aria: el.getAttribute('aria-label'),
          text: (el.innerText || '').trim().slice(0, 30) || null,
          rect: (() => {
            const r = el.getBoundingClientRect()
            return r.width && r.height ? `${Math.round(r.width)}x${Math.round(r.height)}` : null
          })(),
        }
      : null

  const trigger = byTestId('settings-trigger')
  steps.push({ step: 'settings-trigger存在', value: describe(trigger) })

  if (trigger) {
    // Dispatch a full pointer/mouse sequence: MUI ActionIcon listens through React's
    // synthetic events, and a bare .click() can miss when the element is inside a
    // transition-opacity drawer that has not settled.
    const r = trigger.getBoundingClientRect()
    const opts = { bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, button: 0 }
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
      const Ctor = type.startsWith('pointer') && window.PointerEvent ? PointerEvent : MouseEvent
      trigger.dispatchEvent(new Ctor(type, opts))
    }
    await sleep(2500)
  }

  steps.push({
    step: '路径',
    value: location.pathname,
    settingsTriggerStillInDom: !!byTestId('settings-trigger'),
    sidebarInDom: !!byTestId('sidebar'),
  })

  const nodes = Array.from(
    document.querySelectorAll('a, button, [role="button"], [role="tab"], [role="menuitem"], [data-testid]')
  )
  const items = nodes
    .map((n) => ({
      text: (n.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 36) || null,
      href: n.getAttribute('href') || null,
      testid: n.getAttribute('data-testid') || null,
    }))
    .filter((n) => n.text || n.href || n.testid)
  const seen = new Set()
  const unique = items.filter((n) => {
    const k = (n.text || '') + '|' + (n.href || '') + '|' + (n.testid || '')
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })

  const hrefs = unique.map((n) => n.href).filter(Boolean)
  const testids = unique.map((n) => n.testid).filter(Boolean)
  const labels = unique.map((n) => n.text).filter(Boolean)
  const haystack = (hrefs.join(' ') + ' ' + testids.join(' ') + ' ' + labels.join(' ')).toLowerCase()
  const bodyText = document.body.innerText || ''

  return {
    steps,
    finalPath: location.pathname,
    settingsHrefs: hrefs.filter((h) => h.includes('/settings')),
    settingsTestIds: testids.filter((t) => /settings|mcp|knowledge|skill|agent/i.test(t)),
    labelsAll: labels,
    desktopOnlyPresent: {
      mcp: /mcp/.test(haystack),
      knowledgeBase: /knowledge/.test(haystack) || /知识库/.test(labels.join(' ')),
      skills: /skills/.test(haystack) || /技能/.test(labels.join(' ')),
      agentMode: /agent/.test(haystack) || /智能体/.test(labels.join(' ')),
    },
    forbidden: {
      chatboxAI: /chatbox ai/i.test(bodyText),
      upgradeCta: /升级|订阅|购买|试用|Upgrade|Subscribe|Buy|Trial/i.test(bodyText),
    },
    bodyTextExcerpt: bodyText.replace(/\s+/g, ' ').slice(0, 500),
  }
})()
