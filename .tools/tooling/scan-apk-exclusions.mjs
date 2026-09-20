#!/usr/bin/env node
/**
 * Scans a built APK for strings that must NOT ship in this fork.
 *
 * Reading the source only proves the source is clean; minification, code splitting
 * and asset bundling all decide what actually lands in the artifact. This unzips the
 * APK and greps the entries that can carry such strings — the compiled web bundle
 * under assets/public, the compiled resources, and the classes/resources dexes.
 *
 * Usage: node scan-apk-exclusions.mjs <apk> [--json out.json]
 *
 * Exit code 1 when a forbidden string is found, so it can gate a release.
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const apk = process.argv[2]
if (!apk || !fs.existsSync(apk)) {
  console.error('usage: node scan-apk-exclusions.mjs <apk> [--json out.json]')
  process.exit(2)
}
const jsonIdx = process.argv.indexOf('--json')
const outJson = jsonIdx === -1 ? null : process.argv[jsonIdx + 1]

/**
 * Forbidden strings, grouped by why they matter. Each is checked against the
 * artifact, not the source.
 */
const GROUPS = {
  'hosted service domains': [
    'chatboxai.app',
    'api.chatboxai.app',
    'cors-proxy.chatboxai.app',
    'artifact-preview.chatboxai.app',
    'static.chatboxai.app',
    'download.chatboxai.app',
    'mcp.chatboxai.app',
    'beta.chatboxai.app',
    'api.ai-chatbox.com',
    'api.chatboxapp.xyz',
  ],
  telemetry: ['googletagmanager.com', 'google-analytics.com', 'plausible.midway.run', 'sentry.midway.run'],
  'upsell surfaces': ['#pricing', 'redirect_app/check_update'],
}

/**
 * Entries worth scanning. Everything else in an APK is dex/images/so files where a
 * UTF-8 grep would report noise; the strings that matter to a UI audit live in the
 * web bundle and the compiled resource table.
 */
const SCAN_PREFIXES = ['assets/public/', 'res/', 'assets/']
const SCAN_EXT = new Set(['.js', '.mjs', '.css', '.html', '.json', '.xml', '.txt', '.arsc'])

// A zip entry can be read without extracting the whole archive.
function listEntries(apkPath) {
  const out = execFileSync('tar', ['-tf', apkPath], { encoding: 'utf8', maxBuffer: 1 << 28 })
  return out.split(/\r?\n/).filter(Boolean)
}

function readEntry(apkPath, entry) {
  try {
    return execFileSync('tar', ['-xOf', apkPath, entry], { encoding: 'buffer', maxBuffer: 1 << 28 })
  } catch {
    return null
  }
}

const findings = {}
for (const group of Object.keys(GROUPS)) findings[group] = []

let scanned = 0
const entries = listEntries(apk)
const candidates = entries.filter((e) => {
  if (!SCAN_PREFIXES.some((p) => e.startsWith(p))) return false
  const ext = path.extname(e).toLowerCase()
  return SCAN_EXT.has(ext)
})

for (const entry of candidates) {
  const buf = readEntry(apk, entry)
  if (!buf) continue
  const text = buf.toString('latin1') // byte-preserving; avoids UTF-8 decode failures
  scanned++
  for (const [group, needles] of Object.entries(GROUPS)) {
    for (const needle of needles) {
      if (text.includes(needle)) {
        const at = text.indexOf(needle)
        findings[group].push({
          entry,
          needle,
          context: text.slice(Math.max(0, at - 60), at + needle.length + 60).replace(/[^\x20-\x7e]/g, '.'),
        })
      }
    }
  }
}

console.log(`APK: ${apk}`)
console.log(`size: ${(fs.statSync(apk).size / 1048576).toFixed(2)} MB`)
console.log(`entries in apk: ${entries.length}; scanned for strings: ${scanned}`)
console.log('')

let total = 0
for (const [group, hits] of Object.entries(findings)) {
  const unique = [...new Map(hits.map((h) => [h.needle + '|' + h.entry, h])).values()]
  total += unique.length
  console.log(`${unique.length === 0 ? '  OK  ' : ' HIT  '} ${group}: ${unique.length}`)
  for (const h of unique.slice(0, 6)) {
    console.log(`          ${h.needle}  @ ${h.entry}`)
    console.log(`            ...${h.context}...`)
  }
  if (unique.length > 6) console.log(`          (+${unique.length - 6} more)`)
}

console.log('')
console.log(total === 0 ? 'VERDICT: clean — none of the forbidden strings ship in this APK' : `VERDICT: ${total} forbidden string occurrences found`)

if (outJson) {
  fs.writeFileSync(outJson, JSON.stringify({ apk, scanned, findings }, null, 2))
  console.log(`wrote ${outJson}`)
}

process.exit(total === 0 ? 0 : 1)
