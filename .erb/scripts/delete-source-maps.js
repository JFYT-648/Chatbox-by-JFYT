import fs from 'fs'
import path from 'path'
import webpackPaths from '../configs/webpack.paths'

/**
 * Removes the source maps emitted next to the built code.
 *
 * Why this matters: the renderer bundle is ~11 MB of JavaScript and Vite writes a
 * map beside every chunk. Those maps are otherwise packed into the installer and,
 * on Android, into the APK — source disclosure plus a large share of the artefact
 * size. Measured on the Android build: 391 maps.
 *
 * Why it walks the tree instead of using globs: `rimraf`'s `glob` option delegates
 * to the `glob` package, which only understands forward slashes, while `path.join`
 * produces backslashes on Windows. A pattern like
 * `path.join(distRendererPath, '**​/*.js.map')` therefore reaches glob with a
 * backslash where a separator is expected and matches nothing. That is not
 * hypothetical — it is why the previous revision of this file deleted 2 of 391
 * maps: the flat `*.js.map` patterns survived (they contain no separator to
 * corrupt) while every `**​/*.js.map` pattern silently matched zero files. The
 * upstream copy this was modelled on has the same defect on Windows.
 *
 * A directory walk has no path-syntax ambiguity on any platform, so it cannot
 * silently degrade the way a malformed glob does.
 */

const SOURCE_MAP_SUFFIXES = ['.js.map', '.css.map']

function removeSourceMaps(root) {
  if (!fs.existsSync(root)) return 0
  let removed = 0
  const stack = [root]
  while (stack.length > 0) {
    const dir = stack.pop()
    let entries
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        stack.push(full)
      } else if (entry.isFile() && SOURCE_MAP_SUFFIXES.some((suffix) => entry.name.endsWith(suffix))) {
        try {
          fs.rmSync(full, { force: true })
          removed++
        } catch {
          // A map that cannot be removed is not worth failing the build over; the
          // count below still makes a silent regression visible in the build log.
        }
      }
    }
  }
  return removed
}

export default function deleteSourceMaps() {
  const removed = removeSourceMaps(webpackPaths.distMainPath) + removeSourceMaps(webpackPaths.distRendererPath)
  console.log(`deleteSourceMaps: removed ${removed} source map file(s)`)
}
