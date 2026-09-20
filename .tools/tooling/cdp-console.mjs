/**
 * Dumps console messages and uncaught exceptions from a CDP page target.
 *
 * CDP buffers console entries and exceptions per target, so `Runtime.enable` and
 * `Log.enable` replay what happened before this script attached — which is what
 * makes it possible to diagnose a page that already failed during startup.
 *
 * Usage:
 *   node cdp-console.mjs [--wait 3000] [--all]
 *
 * Env:
 *   CDP_PORT          debugging port (default 9333)
 *   CDP_URL_PATTERN   substring used to pick the page target
 */
const PORT = process.env.CDP_PORT || '9333'
const args = process.argv.slice(2)
const waitIdx = args.indexOf('--wait')
const WAIT = waitIdx === -1 ? 1500 : Number(args[waitIdx + 1])
const SHOW_ALL = args.includes('--all')

async function getPageTarget() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json`)
  const targets = await res.json()
  const pages = targets.filter((t) => t.type === 'page' && t.webSocketDebuggerUrl)
  const pattern = process.env.CDP_URL_PATTERN
  const preferred =
    (pattern ? pages.find((t) => (t.url || '').includes(pattern)) : undefined) ||
    pages.find((t) => (t.url || '').startsWith('http')) ||
    pages[0]
  if (!preferred) throw new Error('no page target found')
  return preferred
}

const target = await getPageTarget()
console.log(`# target: ${target.title || '(untitled)'}  ${target.url}`)

const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve)
  ws.addEventListener('error', (e) => reject(new Error('ws error: ' + (e.message || 'unknown'))))
})

let nextId = 1
const send = (method, params = {}) => {
  const id = nextId++
  return new Promise((resolve) => {
    const onMessage = (event) => {
      const msg = JSON.parse(event.data)
      if (msg.id !== id) return
      ws.removeEventListener('message', onMessage)
      resolve(msg)
    }
    ws.addEventListener('message', onMessage)
    ws.send(JSON.stringify({ id, method, params }))
  })
}

const lines = []

const render = (entry) => {
  if (entry.type === 'exception') {
    return `[exception] ${entry.text}`
  }
  const level = entry.level || entry.type
  if (!SHOW_ALL && (level === 'verbose' || level === 'debug')) return null
  return `[${level}] ${entry.text}`
}

ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data)
  if (msg.method === 'Runtime.consoleAPICalled') {
    const text = (msg.params.args || [])
      .map((a) => {
        if (a.type === 'string') return a.value
        if ('value' in a) return JSON.stringify(a.value)
        if (a.description) return a.description
        return a.type
      })
      .join(' ')
    const line = `[${msg.params.type}] ${text}`
    lines.push(line)
    console.log(line)
  } else if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params.exceptionDetails
    const desc = d.exception?.description || d.text
    const line = `[exception] ${desc}`
    lines.push(line)
    console.log(line)
  } else if (msg.method === 'Log.entryAdded') {
    const line = render({ level: msg.params.entry.level, text: msg.params.entry.text })
    if (line) {
      lines.push(line)
      console.log(line)
    }
  }
})

await send('Runtime.enable')
await send('Log.enable')

await new Promise((r) => setTimeout(r, WAIT))

console.log('# ---')
console.log(`# ${lines.length} entries total`)
ws.close()
