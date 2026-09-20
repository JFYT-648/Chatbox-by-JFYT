#!/usr/bin/env node
/**
 * Cross-checks the Android packaging identity against the Windows one, the way
 * .tools/tooling/verify-identity.cjs does for electron-builder.
 *
 * Both platforms must present the same identifier so a device treats them as the
 * same product family and a future reader can see at a glance that they agree:
 *
 *   Windows  electron-builder.yml  appId        -> jfyt.chatbox.app
 *   Android  capacitor.config.ts   appId        -> jfyt.chatbox.app
 *
 * The Android side additionally requires a valid Java package name and duplicates
 * the identity into generated files (strings.xml, android/app/build.gradle), so this
 * script proves the copies still match the source of truth and fails loudly when a
 * `cap sync` or a manual edit drifts.
 *
 * Usage: node verify-android-identity.cjs
 */
const fs = require('node:fs')
const path = require('node:path')

const repo = path.resolve(__dirname, '..', '..')
const checks = []
const fail = (name, detail) => checks.push({ ok: false, name, detail })
const pass = (name, detail) => checks.push({ ok: true, name, detail })

const read = (p) => fs.readFileSync(path.join(repo, p), 'utf8')
const exists = (p) => fs.existsSync(path.join(repo, p))

// --- source of truth -------------------------------------------------------

let windowsAppId = null
{
  const yml = read('electron-builder.yml')
  const m = yml.match(/^\s*appId:\s*(\S+)\s*$/m)
  if (m) windowsAppId = m[1]
  else fail('electron-builder.yml appId', 'not found')
}

let androidAppId = null
let androidAppName = null
{
  const ts = read('capacitor.config.ts')
  const id = ts.match(/appId:\s*'([^']+)'/)
  const name = ts.match(/appName:\s*'([^']+)'/)
  if (id) androidAppId = id[1]
  else fail('capacitor.config.ts appId', 'not found')
  if (name) androidAppName = name[1]
  else fail('capacitor.config.ts appName', 'not found')
}

if (windowsAppId && androidAppId) {
  if (windowsAppId === androidAppId) {
    pass('appId agrees with Windows', androidAppId)
  } else {
    fail('appId mismatch', `windows=${windowsAppId} android=${androidAppId}`)
  }
}

// The Android applicationId is also a Java package name, so it must survive the
// stricter rules the JVM applies to each segment.
if (androidAppId) {
  const segments = androidAppId.split('.')
  const bad = segments.filter((s) => !/^[A-Za-z_][A-Za-z0-9_]*$/.test(s))
  if (bad.length === 0) pass('appId is a valid Java package name', androidAppId)
  else fail('appId is not a valid Java package name', bad.join(', '))
}

// --- generated copies ------------------------------------------------------

if (exists('android/app/src/main/res/values/strings.xml') && androidAppId) {
  const strings = read('android/app/src/main/res/values/strings.xml')
  const pkg = strings.match(/<string name="package_name">([^<]+)<\/string>/)
  const appName = strings.match(/<string name="app_name">([^<]+)<\/string>/)
  if (pkg && pkg[1] === androidAppId) pass('strings.xml package_name', pkg[1])
  else fail('strings.xml package_name', pkg ? pkg[1] : 'missing')

  if (appName && androidAppName && appName[1] === androidAppName) pass('strings.xml app_name', appName[1])
  else fail('strings.xml app_name', appName ? appName[1] : 'missing')
} else {
  fail('android/ project', 'not generated yet (run `npx cap add android`)')
}

if (exists('android/app/build.gradle') && androidAppId) {
  const gradle = read('android/app/build.gradle')
  const appId = gradle.match(/applicationId\s+"([^"]+)"/)
  const ns = gradle.match(/namespace\s+"([^"]+)"/)
  const versionCode = gradle.match(/versionCode\s+(\d+)/)
  const versionName = gradle.match(/versionName\s+"([^"]+)"/)
  if (appId && appId[1] === androidAppId) pass('build.gradle applicationId', appId[1])
  else fail('build.gradle applicationId', appId ? appId[1] : 'missing')
  if (ns && ns[1] === androidAppId) pass('build.gradle namespace', ns[1])
  else fail('build.gradle namespace', ns ? ns[1] : 'missing')
  if (versionCode && versionName) pass('build.gradle version', `${versionName[1]} (${versionCode[1]})`)
  else fail('build.gradle version', 'missing')
}

// --- deep link scheme, cross-checked like installer.nsh on Windows ---------
//
// A scheme string appearing anywhere in the manifest proves nothing: an
// intent-filter only makes a link resolvable when it also carries the VIEW action
// and the DEFAULT + BROWSABLE categories, and a scheme sitting in some other
// filter would look identical to a naive grep. So this parses the filters and
// checks the conditions Android actually matches on.
//
// The same constant is cross-checked against assets/installer.nsh on Windows by
// verify-identity.cjs; on Android this script is the only guard, because a wrong
// scheme fails silently — the app simply never receives the link.

if (exists('android/app/src/main/AndroidManifest.xml')) {
  const manifest = read('android/app/src/main/AndroidManifest.xml')
  const js = read('src/shared/deep-link.ts')
  const schemeMatch = js.match(/DEEP_LINK_SCHEME\s*=\s*'([^']+)'/)
  const expected = schemeMatch ? schemeMatch[1] : null

  if (!expected) {
    fail('deep-link scheme', 'DEEP_LINK_SCHEME not found in src/shared/deep-link.ts')
  } else {
    // Every <intent-filter> ... </intent-filter> block, with its own tags.
    const filters = [...manifest.matchAll(/<intent-filter\b[^>]*>([\s\S]*?)<\/intent-filter>/g)].map((m) => m[1])

    const schemesIn = (body) => [...body.matchAll(/<data\b[^>]*android:scheme="([^"]+)"/g)].map((m) => m[1])
    const hasTag = (body, re) => re.test(body)

    // A filter that Android will actually route a custom-scheme link to.
    const deeplinkFilters = filters.filter(
      (body) =>
        hasTag(body, /android:name="android\.intent\.action\.VIEW"/) &&
        hasTag(body, /android:name="android\.intent\.category\.DEFAULT"/) &&
        hasTag(body, /android:name="android\.intent\.category\.BROWSABLE"/) &&
        schemesIn(body).includes(expected)
    )

    if (deeplinkFilters.length > 0) {
      const host = deeplinkFilters[0].match(/android:host="([^"]+)"/)
      pass(
        'deep-link scheme is registered in a routable intent-filter',
        `${expected} (VIEW + DEFAULT + BROWSABLE${host ? `, host=${host[1]}` : ', no host — any host routed'})`
      )
    } else {
      const allSchemes = filters.flatMap(schemesIn)
      const viewButNotBrowsable = filters.some(
        (b) => hasTag(b, /action\.VIEW/) && schemesIn(b).includes(expected) && !hasTag(b, /category\.BROWSABLE/)
      )
      fail(
        'deep-link scheme is not routable',
        `expected "${expected}" in a VIEW+DEFAULT+BROWSABLE filter; ` +
          `schemes present: [${[...new Set(allSchemes)].join(', ') || 'none'}]` +
          (viewButNotBrowsable ? '; a VIEW filter exists but lacks BROWSABLE, so links from browsers will not resolve' : '')
      )
    }

    // A second filter claiming the same scheme is a real hazard: Android would
    // show a disambiguation prompt, or hand the link to whichever filter wins.
    if (deeplinkFilters.length > 1) {
      fail('duplicate deep-link intent-filters', `${deeplinkFilters.length} filters claim "${expected}"`)
    }
  }
}

// --- report ----------------------------------------------------------------

const width = Math.max(...checks.map((c) => c.name.length))
for (const c of checks) {
  console.log(`${c.ok ? '  OK  ' : ' FAIL '} ${c.name.padEnd(width)}  ${c.detail}`)
}
const failed = checks.filter((c) => !c.ok).length
console.log(`\n${checks.length - failed}/${checks.length} checks passed`)
process.exit(failed === 0 ? 0 : 1)
