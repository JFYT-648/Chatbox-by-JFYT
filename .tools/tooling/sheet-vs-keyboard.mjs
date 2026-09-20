// Verify the copilot-settings bottom sheet against the keyboard.
//
// Reproduces the reported case: open the sheet, focus a text field so the IME opens,
// then check whether the sheet's action buttons are still within the visible viewport
// (i.e. above the keyboard) instead of being covered by it.
//
// Usage: node sheet-vs-keyboard.mjs <wsUrl>
const wsUrl = process.argv[2]
if (!wsUrl) {
  console.error('usage: node sheet-vs-keyboard.mjs <wsUrl>')
  process.exit(2)
}

let nextId = 1
const connect = (url) =>
  new Promise((resolve, reject) => {
    const ws = new WebSocket(url)
    ws.addEventListener('open', () => resolve(ws))
    ws.addEventListener('error', (e) => reject(new Error('ws error: ' + (e.message || 'unknown'))))
  })

const send = (ws) => (method, params = {}) =>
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

const ws = await connect(wsUrl)
const raw = send(ws)
const evaluate = async (expression) => {
  const r = await raw('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (r.exceptionDetails) return { error: r.exceptionDetails.text || 'exception' }
  return r.result.value
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Click the element whose trimmed text exactly matches `label`, via CDP (MIUI blocks
// `adb shell input`).
async function clickText(label) {
  const posJson = await evaluate(
    "(function(){var el=Array.prototype.slice.call(document.querySelectorAll('button,a,[role=button],div,span')).filter(function(e){return e.children.length===0 && (e.textContent||'').trim()===" +
      JSON.stringify(label) +
      "})[0]; if(!el) return 'null'; var r=el.getBoundingClientRect(); return JSON.stringify({x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)});})()",
  )
  if (posJson === 'null' || posJson == null) return false
  const { x, y } = JSON.parse(posJson)
  await raw('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
  await raw('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
  return true
}

// Report the sheet's geometry relative to the visible viewport.
const SHEET_PROBE = `
  (function(){
    var cs = getComputedStyle(document.documentElement);
    var vh = window.innerHeight;
    // The bottom sheet renders as a fixed, bottom-anchored container.
    var fixed = Array.prototype.slice.call(document.querySelectorAll('div')).filter(function(e){
      var s = getComputedStyle(e);
      return s.position === 'fixed' && s.bottom !== 'auto' && e.getBoundingClientRect().height > 100;
    });
    var sheet = fixed.sort(function(a,b){ return b.getBoundingClientRect().height - a.getBoundingClientRect().height })[0] || null;
    var actions = Array.prototype.slice.call(document.querySelectorAll('button')).filter(function(b){
      var t = (b.textContent||'').trim();
      return t === '保存' || t === '取消' || t === 'Save' || t === 'Cancel' || t === '确定';
    }).map(function(b){
      var r = b.getBoundingClientRect();
      return { text: (b.textContent||'').trim(), top: Math.round(r.top), bottom: Math.round(r.bottom), inViewport: r.bottom <= vh && r.top >= 0 };
    });
    return JSON.stringify({
      innerHeight: vh,
      safeBottom: (cs.getPropertyValue('--mobile-safe-area-inset-bottom')||'').trim(),
      sheet: sheet ? { top: Math.round(sheet.getBoundingClientRect().top), bottom: Math.round(sheet.getBoundingClientRect().bottom), height: Math.round(sheet.getBoundingClientRect().height), inViewport: sheet.getBoundingClientRect().bottom <= vh + 1 } : null,
      sheetTallerThanViewport: sheet ? sheet.getBoundingClientRect().height > vh : null,
      actionButtons: actions,
      activeElement: document.activeElement ? document.activeElement.tagName : null
    });
  })()
`

console.log('--- navigating to my copilots ---')
const clickedNav = await clickText('我的搭档')
console.log('clicked 我的搭档: ' + clickedNav)
await sleep(3500)
console.log('url: ' + (await evaluate('location.href')))

console.log('--- opening the create-copilot sheet ---')
const opened = (await clickText('创建')) || (await clickText('创建搭档')) || (await clickText('新建'))
console.log('clicked create: ' + opened)
await sleep(2500)

console.log('SHEET (no keyboard): ' + (await evaluate(SHEET_PROBE)))

// Focus the first text field inside the sheet to raise the IME.
const focusJson = await evaluate(`
  (function(){
    var inputs = Array.prototype.slice.call(document.querySelectorAll('input:not([type=hidden]), textarea'));
    if (!inputs.length) return 'null';
    var el = inputs[0];
    var r = el.getBoundingClientRect();
    return JSON.stringify({ x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2) });
  })()
`)
if (focusJson && focusJson !== 'null') {
  const { x, y } = JSON.parse(focusJson)
  await raw('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
  await raw('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
  console.log('--- clicked first input at ' + x + ',' + y + ' to raise IME ---')
  await sleep(4000)
  console.log('SHEET (keyboard open): ' + (await evaluate(SHEET_PROBE)))
} else {
  console.log('no input field found inside the sheet')
}

ws.close()
