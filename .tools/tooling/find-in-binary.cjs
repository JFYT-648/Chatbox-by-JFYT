// Search a binary for a UTF-16LE and a UTF-8 occurrence of the given strings, to
// prove they were compiled into the NSIS installer rather than silently dropped.
const fs = require('node:fs')

const [, , file, ...needles] = process.argv
const buf = fs.readFileSync(file)

const utf16 = (s) => Buffer.from(s, 'utf16le')
const utf8 = (s) => Buffer.from(s, 'utf8')

console.log(`file: ${file}  (${(buf.length / 1024 / 1024).toFixed(1)} MB)`)
for (const needle of needles) {
  const asU16 = buf.includes(utf16(needle))
  const asU8 = buf.includes(utf8(needle))
  console.log(
    `  ${JSON.stringify(needle).padEnd(34)} utf16le=${String(asU16).padEnd(5)} utf8=${String(asU8).padEnd(5)} ${
      asU16 || asU8 ? 'FOUND' : 'MISSING'
    }`
  )
}
