/**
 * Minimal Chrome DevTools Protocol client for the running dev app.
 *
 * Used to inspect the Chatbox renderer without a visible window: the app is
 * launched with --remote-debugging-port, this script attaches to the renderer
 * target and evaluates expressions in the page, so UI state can be asserted from
 * the DOM instead of from a screenshot.
 *
 * Usage:
 *   node cdp-eval.mjs "<js expression>"        # evaluate, print result
 *   node cdp-eval.mjs --click "<text>"         # click the first element whose text matches
 *   node cdp-eval.mjs --shot <out.png>         # capture a screenshot
 */
const PORT = process.env.CDP_PORT || '9333'

async function getPageTarget() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json`)
  const targets = await res.json()
  const pages = targets.filter((t) => t.type === 'page' && t.webSocketDebuggerUrl)
  // CDP_URL_PATTERN lets the mobile harness pin the target when several pages are
  // open in the same browser profile (the dev app runs on 1212, the built mobile
  // bundle is served on 4199).
  const pattern = process.env.CDP_URL_PATTERN
  const preferred =
    (pattern ? pages.find((t) => (t.url || '').includes(pattern)) : undefined) ||
    pages.find((t) => (t.url || '').includes('localhost:1212')) ||
    pages.find((t) => (t.url || '').startsWith('http')) ||
    pages[0]
  if (!preferred) throw new Error('no page target found: ' + JSON.stringify(targets, null, 2))
  return preferred
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url)
    ws.addEventListener('open', () => resolve(ws))
    ws.addEventListener('error', (e) => reject(new Error('ws error: ' + (e.message || 'unknown'))))
  })
}

let nextId = 1
function send(ws, method, params = {}) {
  const id = nextId++
  return new Promise((resolve, reject) => {
    const onMessage = (event) => {
      const msg = JSON.parse(event.data)
      if (msg.id !== id) return
      ws.removeEventListener('message', onMessage)
      if (msg.error) reject(new Error(`${method}: ${JSON.stringify(msg.error)}`))
      else resolve(msg.result)
    }
    ws.addEventListener('message', onMessage)
    ws.send(JSON.stringify({ id, method, params }))
  })
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function main() {
  const argv = process.argv.slice(2).filter((a) => {
    // Device-metrics options are handled below, not passed on as an action.
    if (a === '--mobile') return false
    return true
  })

  const mobile = process.argv.includes('--mobile')
  const viewportIdx = process.argv.indexOf('--viewport')
  const viewportArg = viewportIdx === -1 ? undefined : process.argv[viewportIdx + 1]
  const dsfIdx = process.argv.indexOf('--dsf')
  const dsf = dsfIdx === -1 ? 1 : Number(process.argv[dsfIdx + 1])

  const target = await getPageTarget()
  console.log(`# target: ${target.title || '(untitled)'}  ${target.url}`)
  const ws = await connect(target.webSocketDebuggerUrl)
  await send(ws, 'Runtime.enable')

  const evalExpr = async (expression) => {
    const r = await send(ws, 'Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    })
    if (r.exceptionDetails) {
      throw new Error('eval failed: ' + JSON.stringify(r.exceptionDetails.exception || r.exceptionDetails))
    }
    return r.result.value
  }

  // Force a device-sized layout viewport. The host display runs at 150% scaling,
  // which would otherwise shrink the CSS viewport below MUI's `sm` breakpoint and
  // make the app render its small-screen layout regardless of intent.
  const forceViewport = async () => {
    if (!viewportArg && !mobile) return
    const [width, height] = (viewportArg || '412x915').split('x').map(Number)
    await send(ws, 'Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: dsf,
      mobile,
    })
    await sleep(1200)
  }

  if (argv[0] === '--shot') {
    await forceViewport()
    const out = argv[1]
    const { data } = await send(ws, 'Page.captureScreenshot', { format: 'png' })
    const fs = await import('node:fs')
    fs.writeFileSync(out, Buffer.from(data, 'base64'))
    console.log(`# screenshot written: ${out}`)
  } else if (argv[0] === '--file') {
    // Read the expression from a file: avoids every layer of shell quoting.
    const fs = await import('node:fs')
    const expr = fs.readFileSync(argv[1], 'utf8')
    await forceViewport()
    const value = await evalExpr(expr)
    console.log(typeof value === 'string' ? value : JSON.stringify(value, null, 2))
  } else if (argv[0] === '--click') {
    await forceViewport()
    const text = argv[1]
    const clicked = await evalExpr(`(() => {
      const t = ${JSON.stringify(text)};
      const nodes = Array.from(document.querySelectorAll('button,a,[role="button"],[role="tab"],*[class*="cursor-pointer"]'));
      const hit = nodes.find((n) => (n.innerText || '').trim() === t) || nodes.find((n) => (n.innerText || '').includes(t));
      if (!hit) return 'NOT_FOUND';
      hit.click();
      return 'CLICKED: ' + (hit.innerText || '').trim().slice(0, 60);
    })()`)
    console.log(clicked)
    await sleep(1200)
  } else {
    await forceViewport()
    const expr = argv[0] || 'document.title'
    const value = await evalExpr(expr)
    console.log(typeof value === 'string' ? value : JSON.stringify(value, null, 2))
  }

  ws.close()
}

main().catch((e) => {
  console.error('ERROR: ' + e.message)
  process.exit(1)
})
