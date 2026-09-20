// Focus the chat input through CDP and measure whether the viewport shrinks when the
// IME opens. Pure CDP (Input.dispatchMouseEvent) rather than `adb shell input`, because
// MIUI denies the shell INJECT_EVENTS permission.
//
// Prints BEFORE and AFTER as JSON so the two can be diffed directly.
const wsUrl = process.argv[2]
if (!wsUrl) {
  console.error('usage: node kb-resize-test.mjs <wsUrl>')
  process.exit(2)
}

let nextId = 1
function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url)
    ws.addEventListener('open', () => resolve(ws))
    ws.addEventListener('error', (e) => reject(new Error('ws error: ' + (e.message || 'unknown'))))
  })
}

function makeSend(ws) {
  return (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++
      const onMessage = (event) => {
        const msg = JSON.parse(event.data)
        if (msg.id === id) {
          ws.removeEventListener('message', onMessage)
          if (msg.error) reject(new Error(method + ': ' + JSON.stringify(msg.error)))
          else resolve(msg.result)
        }
      }
      ws.addEventListener('message', onMessage)
      ws.send(JSON.stringify({ id, method, params }))
    })
}

const MEASURE = `
  (() => {
    const cs = getComputedStyle(document.documentElement)
    const t = document.querySelector('textarea')
    const r = t ? t.getBoundingClientRect() : null
    return JSON.stringify({
      innerHeight: window.innerHeight,
      vvHeight: window.visualViewport ? Math.round(window.visualViewport.height) : null,
      vvOffsetTop: window.visualViewport ? Math.round(window.visualViewport.offsetTop) : null,
      safeBottom: (cs.getPropertyValue('--mobile-safe-area-inset-bottom') || '').trim(),
      active: document.activeElement ? document.activeElement.tagName : null,
      textareaTop: r ? Math.round(r.top) : null,
      textareaBottom: r ? Math.round(r.bottom) : null,
    })
  })()
`

const ws = await connect(wsUrl)
const send = makeSend(ws)

const before = await send('Runtime.evaluate', { expression: MEASURE, returnByValue: true })
console.log('BEFORE: ' + before.result.value)

// Find the textarea centre and click it via CDP.
const pos = await send('Runtime.evaluate', {
  expression:
    "(() => { const t = document.querySelector('textarea'); if (!t) return 'null'; const r = t.getBoundingClientRect(); return JSON.stringify({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }) })()",
  returnByValue: true,
})
if (pos.result.value === 'null') {
  console.log('NO TEXTAREA FOUND')
  ws.close()
  process.exit(1)
}
const { x, y } = JSON.parse(pos.result.value)
console.log('clicking textarea centre at ' + x + ',' + y)

await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })

// Give the IME animation time to finish.
await new Promise((r) => setTimeout(r, 4000))

const after = await send('Runtime.evaluate', { expression: MEASURE, returnByValue: true })
console.log('AFTER:  ' + after.result.value)

ws.close()
