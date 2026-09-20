/**
 * Serves the built mobile renderer as a real page and stubs the Capacitor native
 * bridge, so the Android build can be inspected through CDP without an emulator.
 *
 * Why this exists: the Android target pushes `platform.isDesktopLike` to false,
 * which switches feature flags, storage backends and settings defaults, and every
 * Capacitor plugin call goes through `window.Capacitor`. The SDK and an emulator
 * are needed to run the real APK, but none of that is needed to answer "what does
 * the shipped bundle actually render and which requests does it actually make" —
 * the bundle is the same JavaScript either way. This harness supplies the native
 * surface that JavaScript touches and nothing more.
 *
 * The stub is injected as the first element of <head>, ahead of the module script,
 * because `src/renderer/platform/mobile_platform.ts` registers an `appUrlOpen`
 * listener from its constructor and `src/renderer/index.tsx` calls
 * `SplashScreen.hide()` during startup; a stub installed after load would be too
 * late.
 *
 * Unknown paths fall back to index.html to mimic the WebView, which keeps SPA
 * routes such as /settings/chat reachable.
 *
 * Usage:
 *   node serve-mobile-build.mjs [--port 4199] [--root release/app/dist/renderer]
 */
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'

const args = process.argv.slice(2)
const readFlag = (name, fallback) => {
  const i = args.indexOf(name)
  return i === -1 ? fallback : args[i + 1]
}
const PORT = Number(readFlag('--port', '4199'))
const ROOT = path.resolve(readFlag('--root', 'release/app/dist/renderer'))

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.webp': 'image/webp',
  '.wasm': 'application/wasm',
  '.map': 'application/json; charset=utf-8',
}

/**
 * Capacitor native bridge stub. Deliberately small: only what this bundle calls.
 * Everything else resolves to a generic plugin whose methods return undefined,
 * matching a plugin that exists but has nothing to say.
 */
const CAPACITOR_STUB = `<script>
(function () {
  window.__CAP_STUB__ = true;
  window.__CAP_CALLS__ = [];
  window.__CAP_APP_URL_OPEN__ = null;

  /*
   * Diagnostic: @capacitor/core reads CapacitorCustomPlatform once while its module
   * evaluates (it captures it into capCustomPlatform). Recording every read plus the
   * platform each registered plugin resolved to makes an otherwise silent mismatch
   * visible — a stub that is present but read too late looks identical, from the
   * app's side, to no stub at all.
   */
  window.__CAP_TRACE__ = [];
  function trace(what, detail) {
    window.__CAP_TRACE__.push({ what: what, detail: detail, at: Date.now() });
  }
  var customPlatformValue = null;
  Object.defineProperty(window, 'CapacitorCustomPlatform', {
    configurable: true,
    get: function () {
      trace('customPlatformRead', customPlatformValue ? customPlatformValue.name : null);
      return customPlatformValue;
    },
    set: function (v) {
      trace('customPlatformSet', v && v.name);
      customPlatformValue = v;
    },
  });

  function record(plugin, method, args) {
    window.__CAP_CALLS__.push({ plugin: plugin, method: method, at: Date.now() });
  }

  var listeners = {};
  function addListener(eventName, cb) {
    (listeners[eventName] = listeners[eventName] || []).push(cb);
    return Promise.resolve({
      remove: function () {
        listeners[eventName] = (listeners[eventName] || []).filter(function (f) { return f !== cb; });
      },
    });
  }
  window.__capFireListener__ = function (eventName, payload) {
    (listeners[eventName] || []).forEach(function (cb) { cb(payload); });
  };

  // A server-oriented Web SQL shim would be wrong here; instead the SQLite plugin
  // reports itself unavailable, which is what the renderer's storage layer already
  // handles for a device without the plugin.
  var SQLITE_METHODS = [
    'createConnection', 'closeConnection', 'closeAllConnections', 'isConnection',
    'open', 'execute', 'executeSet', 'run', 'query', 'isDBOpen', 'isDBExists',
    'deleteDatabase', 'beginTransaction', 'commitTransaction', 'rollbackTransaction',
    'isTransactionActive', 'getVersion', 'getSyncDate', 'exportToJson',
    'deleteExportedRows', 'checkConnectionsConsistency', 'retrieveConnection',
  ];
  /*
   * The SQLite stub keeps a real in-memory 'key_value' table rather than resolving
   * every call with an empty result.
   *
   * A no-op stub sends the renderer into an endless restart: storage migrations
   * write the bumped config version, read it back to confirm, get nothing, and ask
   * for a relaunch — which reruns the migration and loops forever without ever
   * mounting. The app's storage layer uses exactly one table shape
   * (key_value(key TEXT PRIMARY KEY, value TEXT)), so implementing it is enough.
   */
  var sqliteTables = {};
  window.__SQL_TRACE__ = [];
  function traceSql(kind, opts) {
    window.__SQL_TRACE__.push({
      kind: kind,
      db: opts && opts.database,
      statement: String((opts && opts.statement) || '').replace(/\s+/g, ' ').slice(0, 200),
      values: opts && opts.values,
    });
  }
  function tableFor(db) {
    if (!sqliteTables[db]) sqliteTables[db] = new Map();
    return sqliteTables[db];
  }
  function sqliteRun(opts) {
    traceSql('run/execute', opts);
    var table = tableFor(opts && opts.database);
    var stmt = String((opts && opts.statement) || '');
    var values = (opts && opts.values) || [];
    if (/CREATE\s+TABLE/i.test(stmt)) {
      return { changes: { changes: 0 } };
    }
    if (/key_value/i.test(stmt) && /(INSERT|REPLACE)/i.test(stmt)) {
      table.set(String(values[0]), values[1] === undefined ? null : String(values[1]));
      return { changes: { changes: 1 } };
    }
    if (/key_value/i.test(stmt) && /DELETE/i.test(stmt)) {
      table.delete(String(values[0]));
      return { changes: { changes: 1 } };
    }
    return { changes: { changes: 0 } };
  }
  function sqliteQuery(opts) {
    traceSql('query', opts);
    var table = tableFor(opts && opts.database);
    var stmt = String((opts && opts.statement) || '');
    var values = (opts && opts.values) || [];
    if (/key_value/i.test(stmt)) {
      if (/WHERE|key\s*=/i.test(stmt) && values.length > 0) {
        var k = String(values[0]);
        return { values: table.has(k) ? [{ key: k, value: table.get(k) }] : [] };
      }
      return {
        values: Array.from(table.entries()).map(function (e) {
          return { key: e[0], value: e[1] };
        }),
      };
    }
    return { values: [] };
  }
  function makeSqlitePlugin() {
    var plugin = {};
    SQLITE_METHODS.forEach(function (m) {
      plugin[m] = function () { return Promise.resolve({}); };
    });
    // The plugin's SQLiteConnection wrapper calls these three with an options
    // object ({ database, statement | statements, values }) and expects
    // { changes: { changes: n } } or { values: [...] } back. Everything above this
    // layer — open/close/transactions — is bookkeeping the wrapper does itself.
    plugin.createConnection = function () { return Promise.resolve(); };
    plugin.closeConnection = function () { return Promise.resolve(); };
    plugin.execute = function (opts) { return Promise.resolve(sqliteRun(opts)); };
    plugin.run = function (opts) { return Promise.resolve(sqliteRun(opts)); };
    plugin.query = function (opts) { return Promise.resolve(sqliteQuery(opts)); };
    plugin.isDBExists = function () { return Promise.resolve({ result: true }); };
    plugin.isConnection = function () { return Promise.resolve({ result: true }); };
    plugin.open = function () { return Promise.resolve(); };
    return plugin;
  }
  var PLUGINS = {
    App: {
      addListener: function (name, cb) { record('App', 'addListener:' + name); return addListener(name, cb); },
      getInfo: function () { record('App', 'getInfo'); return Promise.resolve({ id: 'jfyt.chatbox.app', name: 'Chatbox by JFYT', version: '1.23.3', build: '1023003', platform: 'android' }); },
      getState: function () { return Promise.resolve({ isActive: true }); },
      getLaunchUrl: function () { return Promise.resolve({ url: window.__CAP_APP_URL_OPEN__ || undefined }); },
      exitApp: function () { record('App', 'exitApp'); return Promise.resolve(); },
      minimizeApp: function () { return Promise.resolve(); },
    },
    Device: {
      getInfo: function () {
        record('Device', 'getInfo');
        return Promise.resolve({
          name: 'CDP harness', model: 'stub', platform: 'android', operatingSystem: 'android',
          osVersion: '15', manufacturer: 'stub', isVirtual: true, webViewVersion: 'stub',
          androidSDKVersion: 35, memUsed: 0, diskFree: 0, realDiskFree: 0, realDiskTotal: 0,
        });
      },
      getBatteryInfo: function () { return Promise.resolve({ batteryLevel: 1, isCharging: true }); },
      getLanguageCode: function () { return Promise.resolve({ value: 'zh-Hans' }); },
      getId: function () { return Promise.resolve({ identifier: 'stub-device-id' }); },
    },
    Browser: {
      open: function (opts) { record('Browser', 'open:' + (opts && opts.url)); return Promise.resolve(); },
      close: function () { return Promise.resolve(); },
      addListener: function (name, cb) { return addListener(name, cb); },
    },
    Keyboard: {
      addListener: function (name, cb) { return addListener(name, cb); },
      setAccessoryBarVisible: function () { return Promise.resolve(); },
      show: function () { return Promise.resolve(); },
      hide: function () { return Promise.resolve(); },
      setResizeMode: function () { return Promise.resolve(); },
      setScroll: function () { return Promise.resolve(); },
    },
    SplashScreen: {
      hide: function () { record('SplashScreen', 'hide'); return Promise.resolve(); },
      show: function () { record('SplashScreen', 'show'); return Promise.resolve(); },
    },
    Toast: {
      show: function (opts) { record('Toast', 'show:' + (opts && opts.text)); return Promise.resolve(); },
    },
    Haptics: {
      impact: function () { record('Haptics', 'impact'); return Promise.resolve(); },
      notification: function () { return Promise.resolve(); },
      vibrate: function () { return Promise.resolve(); },
      selectionStart: function () { return Promise.resolve(); },
      selectionChanged: function () { return Promise.resolve(); },
      selectionEnd: function () { return Promise.resolve(); },
    },
    Share: {
      share: function (opts) { record('Share', 'share'); return Promise.resolve({ activityType: 'stub' }); },
      canShare: function () { return Promise.resolve({ value: true }); },
    },
    Filesystem: {
      writeFile: function (opts) { record('Filesystem', 'writeFile:' + (opts && opts.path)); return Promise.resolve({ uri: 'file:///stub' + (opts && opts.path) }); },
      readFile: function () { return Promise.resolve({ data: '' }); },
      deleteFile: function () { return Promise.resolve(); },
      mkdir: function () { return Promise.resolve(); },
      readdir: function () { return Promise.resolve({ files: [] }); },
      stat: function () { return Promise.resolve({ type: 'file', size: 0, mtime: Date.now() }); },
      getUri: function (opts) { return Promise.resolve({ uri: 'file:///stub' + (opts && opts.path) }); },
      checkPermissions: function () { return Promise.resolve({ publicStorage: 'granted' }); },
      requestPermissions: function () { return Promise.resolve({ publicStorage: 'granted' }); },
    },
    AppLauncher: {
      openUrl: function (opts) { record('AppLauncher', 'openUrl:' + (opts && opts.url)); return Promise.resolve({ completed: true }); },
      canOpenUrl: function () { return Promise.resolve({ value: true }); },
    },
    CapacitorHttp: {
      request: function (opts) {
        record('CapacitorHttp', 'request:' + (opts && opts.url));
        return Promise.resolve({ status: 599, data: '', headers: {}, url: opts && opts.url });
      },
      get: function () { return Promise.resolve({ status: 599, data: '' }); },
      post: function () { return Promise.resolve({ status: 599, data: '' }); },
    },
    CapacitorSQLite: makeSqlitePlugin(),
    DocumentSaver: {
      saveFile: function (opts) { record('DocumentSaver', 'saveFile:' + (opts && opts.fileName)); return Promise.reject(new Error('DocumentSaver is not implemented in this build')); },
    },
    ChatboxWebView: {
      addListener: function (name, cb) { return addListener(name, cb); },
    },
    SafeArea: {
      getSafeAreaInsets: function () { return Promise.resolve({ insets: { top: 0, right: 0, bottom: 0, left: 0 } }); },
      getStatusBarHeight: function () { return Promise.resolve({ statusBarHeight: 24 }); },
    },
  };

  function genericPlugin(name) {
    return new Proxy({}, {
      get: function (_t, prop) {
        if (prop === 'addListener') return function (n, cb) { return addListener(n, cb); };
        if (typeof prop !== 'string') return undefined;
        return function () { record(name, prop); return Promise.resolve(undefined); };
      },
    });
  }

  /*
   * Registering through CapacitorCustomPlatform rather than window.Capacitor is
   * load-bearing, and the failure mode is misleading if you get it wrong.
   *
   * @capacitor/core decides the platform in getPlatformId(): CapacitorCustomPlatform
   * first, then window.androidBridge, then 'web'. A stub that only sets
   * window.Capacitor is silently overwritten — core reassigns cap.getPlatform and
   * cap.isNativePlatform when its module evaluates — so the platform reads 'web'.
   * SQLite then resolves its *web* implementation, which needs a <jeep-sqlite>
   * element, and the app dies during storage hydration with "The jeep-sqlite
   * element is not present in the DOM!" instead of ever mounting.
   *
   * Platform alone is not enough either. In @capacitor/core's createPluginMethod,
   * a plugin resolves its native implementation only through cap.PluginHeaders —
   * the manifest the native bridge injects, listing each plugin and its methods.
   * Without headers, a plugin whose registered entry has no implementation for the
   * current platform falls through to createPluginMethod(undefined, prop) and
   * throws Unimplemented. The injected SDK does carry plugin implementations, just
   * not under the platform key the plugin registered, so the native bridge has to
   * be emulated here: declare the headers and route calls to the stub plugins.
   *
   * window.Capacitor is captured with a getter/setter pair rather than assigned,
   * because core's module does win.Capacitor = createCapacitor(win) when it
   * evaluates; the setter merges the bridge surface into whatever core created.
   */
  var BRIDGE_METHODS = {};
  Object.keys(PLUGINS).forEach(function (name) {
    BRIDGE_METHODS[name] = Object.keys(PLUGINS[name]);
  });

  var NATIVE_PLUGIN_HEADERS = Object.keys(PLUGINS).map(function (name) {
    return {
      name: name,
      methods: BRIDGE_METHODS[name].map(function (m) { return { name: m, rtype: 'promise' }; }),
    };
  });

  function nativePromise(pluginName, methodName, options) {
    record(pluginName, methodName + '(native)', options);
    var plugin = PLUGINS[pluginName];
    if (!plugin) {
      return Promise.reject(new Error('"' + pluginName + '.' + methodName + '()" is not implemented on android'));
    }
    var fn = plugin[methodName];
    if (typeof fn !== 'function') {
      return Promise.reject(new Error('"' + pluginName + '.' + methodName + '()" is not a function in the stub'));
    }
    try {
      return Promise.resolve(fn.call(plugin, options));
    } catch (e) {
      return Promise.reject(e);
    }
  }

  var capacitorValue = null;
  function decorateCapacitor(cap) {
    if (!cap || cap.__stubDecorated) return cap;
    /*
     * PluginHeaders is what makes @capacitor/core treat a plugin call as a native
     * call. It is not strictly required here — CapacitorCustomPlatform already
     * supplies implementations — but declaring the surface keeps the harness on the
     * same code path a device uses.
     *
     * nativePromise is attached for completeness only: it consults the plugin
     * registry lazily, so the headers may reference methods that only exist after
     * this runs.
     */
    cap.PluginHeaders = NATIVE_PLUGIN_HEADERS;
    cap.nativePromise = nativePromise;
    cap.nativeCallback = function (pluginName, methodName, options) {
      var cb = arguments[arguments.length - 1];
      nativePromise(pluginName, methodName, options).then(
        function (r) { if (typeof cb === 'function') cb(r, undefined); },
        function (e) { if (typeof cb === 'function') cb(undefined, e); }
      );
    };
    cap.convertFileSrc = function (p) { return 'file:///stub' + p; };
    cap.__stubDecorated = true;
    trace('capacitorDecorated', NATIVE_PLUGIN_HEADERS.length + ' plugin headers');
    return cap;
  }

  Object.defineProperty(window, 'Capacitor', {
    configurable: true,
    get: function () {
      return capacitorValue;
    },
    set: function (v) {
      capacitorValue = decorateCapacitor(v);
    },
  });

  window.CapacitorCustomPlatform = {
    name: 'android',
    plugins: new Proxy(PLUGINS, {
      get: function (target, prop) {
        if (typeof prop !== 'string') return undefined;
        return target[prop] || genericPlugin(prop);
      },
    }),
  };
  trace('customPlatformAssigned', 'android');

  // Keep a direct handle for probes; core's own window.Capacitor is left to
  // initialise itself so getPlatform()/isNativePlatform() behave like the device.
  window.CapacitorStubPlugins = PLUGINS;
})();
</script>`

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
  let filePath = path.join(ROOT, urlPath)
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403).end('forbidden')
    return
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(ROOT, 'index.html')
  }

  const ext = path.extname(filePath).toLowerCase()
  const body = fs.readFileSync(filePath)

  if (ext === '.html') {
    const html = body.toString('utf8')
    const headIdx = html.indexOf('<head>')
    const injected =
      headIdx === -1
        ? CAPACITOR_STUB + html
        : html.slice(0, headIdx + '<head>'.length) + CAPACITOR_STUB + html.slice(headIdx + '<head>'.length)
    res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' })
    res.end(injected)
    return
  }

  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' })
  res.end(body)
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`serving ${ROOT}`)
  console.log(`http://127.0.0.1:${PORT}/  (Capacitor stub injected as first <head> script)`)
})
