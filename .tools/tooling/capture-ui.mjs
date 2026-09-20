import fs from 'node:fs'

const PORT = '9333'
const OUT = 'C:\\Users\\Administrator\\Desktop\\work\\chatbox-custom\\.tools\\evidence\\shots'
fs.mkdirSync(OUT, { recursive: true })

const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
// The dev server picks 1212, or the next free port if it is taken.
const page = targets.find((t) => t.type === 'page' && /localhost:12\d\d/.test(t.url || ''))
if (!page) throw new Error('chatbox page target not found')

const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((res, rej) => {
  ws.addEventListener('open', res)
  ws.addEventListener('error', rej)
})

let id = 1
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const myId = id++
    const onMsg = (e) => {
      const m = JSON.parse(e.data)
      if (m.id !== myId) return
      ws.removeEventListener('message', onMsg)
      m.error ? reject(new Error(method + ': ' + JSON.stringify(m.error))) : resolve(m.result)
    }
    ws.addEventListener('message', onMsg)
    ws.send(JSON.stringify({ id: myId, method, params }))
  })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const evaluate = async (expression) =>
  (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value

await send('Runtime.enable')
await send('Page.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false })
await sleep(1500)

const clickLabel = async (label) => {
  await evaluate(`(() => {
    const all = Array.from(document.querySelectorAll('a,button,[role="button"]'));
    const hit = all.find((el) => (el.innerText || '').trim() === ${JSON.stringify(label)})
      || all.find((el) => (el.innerText || '').trim().startsWith(${JSON.stringify(label)}));
    if (hit) hit.click();
    return !!hit;
  })()`)
  await sleep(1600)
}

const shot = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  const path = `${OUT}\\${name}.png`
  fs.writeFileSync(path, Buffer.from(data, 'base64'))
  console.log('saved ' + path)
}

// 1. Chat settings with the metadata explainer expanded
await evaluate(`location.hash = '#/settings'`)
await sleep(1500)
await clickLabel('对话设置')
await evaluate(`(() => {
  const b = Array.from(document.querySelectorAll('button')).find((x) => /具体注入了什么|What gets injected/.test(x.innerText || ''));
  if (b) b.click();
  return !!b;
})()`)
await sleep(900)
await shot('01-chat-settings-metadata-help')

// 2. Model provider list
await clickLabel('模型提供方')
await shot('02-model-providers')

// Leave the app in its natural layout.
await send('Emulation.clearDeviceMetricsOverride')
ws.close()
console.log('done')
