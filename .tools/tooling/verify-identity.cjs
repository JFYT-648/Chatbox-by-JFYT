// Reproduce electron-builder's own naming logic to confirm what a package run
// would actually produce, using the real config and the real dependencies.
const fs = require('node:fs')
const path = require('node:path')
const yaml = require('js-yaml')
const sanitize = require('sanitize-filename')

// Lives in .tools/tooling/, so the repository root is two levels up.
const repo = path.resolve(__dirname, '..', '..')
const cfg = yaml.load(fs.readFileSync(path.join(repo, 'electron-builder.yml'), 'utf8'))
const releaseApp = JSON.parse(fs.readFileSync(path.join(repo, 'release/app/package.json'), 'utf8'))
const lock = JSON.parse(fs.readFileSync(path.join(repo, 'release/app/package-lock.json'), 'utf8'))

// app-builder-lib/out/appInfo.js:54
const productName = cfg.productName || releaseApp.productName || releaseApp.name
const productFilename = sanitize(productName)

// app-builder-lib/out/targetUtil.js getWindowsInstallationDirName(appInfo, isTryToUseProductName)
// NOTE: this returns the leaf directory NAME only. The parent is decided by the
// install mode: perMachine -> $PROGRAMFILES64, otherwise %LOCALAPPDATA%\Programs.
const INSTALL_DIR_WHITELIST = /^[-_+0-9a-zA-Z .]+$/
const isTryToUseProductName = !(cfg.nsis && cfg.nsis.oneClick === true)
const installDirName =
  isTryToUseProductName && INSTALL_DIR_WHITELIST.test(productFilename) ? productFilename : sanitize(releaseApp.name)

// app-builder-lib/out/targets/nsis/NsisTarget.js: only `perMachine === true` defines
// INSTALL_MODE_PER_ALL_USERS, which is what removes the install-mode choice page and
// pins the parent directory to Program Files.
const perMachine = cfg.nsis && cfg.nsis.perMachine === true
const installDirParent = perMachine ? 'C:\\Program Files' : '%LOCALAPPDATA%\\Programs'
const installMode = perMachine
  ? 'per-machine only (no choice page, elevates)'
  : cfg.nsis && cfg.nsis.selectPerMachineByDefault === true
    ? 'choice page, all-users preselected'
    : 'choice page, current-user preselected'

// app-builder-lib/out/appInfo.js filterCFBundleIdentifier
const bundleId = cfg.appId.replace(/ /g, '-').replace(/[^a-zA-Z0-9.-]/g, '')

// app-builder-lib/out/appInfo.js get companyName() -> metadata.author.name
const companyName = (releaseApp.author && releaseApp.author.name) || null

const rows = [
  ['appId', cfg.appId],
  ['macOS Bundle ID (appId after filter)', bundleId],
  ['appId untouched by the filter?', bundleId === cfg.appId ? 'YES' : 'NO — characters were stripped'],
  ['productName', productName],
  ['install directory', installDirParent + '\\' + installDirName],
  ['install mode', installMode],
  ['executable', productFilename + '.exe'],
  ['uninstaller', 'Uninstall ' + productFilename + '.exe'],
  ['shortcut name', (cfg.nsis && cfg.nsis.shortcutName) || productName],
  ['installer artifact', `${productFilename}-${releaseApp.version}-Setup.exe`],
  ['publisher (Add/Remove Programs)', companyName],
  ['copyright string', `Copyright (c) 2026 ${companyName || productName}`],
  ['packaged userData', '%APPDATA%\\' + releaseApp.productName],
  ['official Chatbox userData', '%APPDATA%\\xyz.chatboxapp.app'],
  ['dev userData (root package.json)', '%APPDATA%\\' + JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8')).productName],
  [
    'deep-link scheme',
    (fs.readFileSync(path.join(repo, 'src/shared/deep-link.ts'), 'utf8').match(/DEEP_LINK_SCHEME = '([^']+)'/) || [])[1],
  ],
  [
    'deep-link dev scheme',
    (fs.readFileSync(path.join(repo, 'src/shared/deep-link.ts'), 'utf8').match(/DEEP_LINK_DEV_SCHEME = '([^']+)'/) || [])[1],
  ],
  ['release/app version', releaseApp.version],
]

const width = Math.max(...rows.map((r) => r[0].length))
for (const [k, v] of rows) console.log(k.padEnd(width) + ' : ' + v)

// The uninstaller cleans the URL-scheme registration by name, so a rename in
// deep-link.ts that misses assets/installer.nsh would silently reintroduce the
// leftover handler pointing at a deleted executable.
const deepLinkSource = fs.readFileSync(path.join(repo, 'src/shared/deep-link.ts'), 'utf8')
const deepLinkScheme = (deepLinkSource.match(/DEEP_LINK_SCHEME = '([^']+)'/) || [])[1]
const installerNsh = fs.readFileSync(path.join(repo, 'assets/installer.nsh'), 'utf8')
const schemeCleanedOnUninstall = installerNsh.includes(`Software\\Classes\\${deepLinkScheme}`)

console.log('')
console.log('checks')
console.log('  install dir uses productName verbatim   :', INSTALL_DIR_WHITELIST.test(productFilename))
console.log('  packaged userData != official           :', releaseApp.productName !== 'xyz.chatboxapp.app')
console.log('  package-lock name matches package.json  :', lock.name === releaseApp.name && lock.packages[''].name === releaseApp.name)
console.log('  version drift (lock vs package.json)    :', lock.version === releaseApp.version ? 'none' : `${lock.version} vs ${releaseApp.version} (pre-existing, npm ci tolerates it)`)
console.log('  uninstaller cleans the URL scheme       :', schemeCleanedOnUninstall ? 'yes' : `NO — installer.nsh does not delete Software\\Classes\\${deepLinkScheme}`)

