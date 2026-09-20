// Read the package.json inside an Electron asar archive without unpacking it.
// asar layout: [8-byte pickle header][JSON header][file data], where the JSON
// header is a pickled string whose length is encoded in the first 16 bytes.
import fs from 'node:fs'

const asarPath = process.argv[2]
const buf = fs.readFileSync(asarPath)

// Pickle: uint32 payloadSize, uint32 headerSize(with padding fields), then the JSON string
const headerSize = buf.readUInt32LE(4)
const headerJsonSize = buf.readUInt32LE(12)
const headerJson = buf.toString('utf8', 16, 16 + headerJsonSize)
const header = JSON.parse(headerJson)

const entry = header.files?.['package.json']
if (!entry) {
  console.log('package.json not found at asar root')
  process.exit(1)
}

const start = 8 + headerSize + Number(entry.offset)
const content = buf.toString('utf8', start, start + entry.size)
const pkg = JSON.parse(content)

console.log(
  JSON.stringify(
    {
      name: pkg.name,
      productName: pkg.productName,
      version: pkg.version,
      main: pkg.main,
      author: pkg.author,
    },
    null,
    2
  )
)
