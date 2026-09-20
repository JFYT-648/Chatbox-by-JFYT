#!/usr/bin/env node
// 轻量文档抓取器：取回网页并把 HTML 粗转成 Markdown 文本。
// 用途：在无浏览器环境下核对上游/官方文档（Android 工具链要求等）。
// 用法: node fetch-doc.mjs <url> [out.md]
const [url, out] = process.argv.slice(2)
if (!url) {
  console.error('usage: node fetch-doc.mjs <url> [out.md]')
  process.exit(2)
}

const res = await fetch(url, {
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) dsh-agent/fetch-doc',
    Accept: 'text/html,application/xhtml+xml,text/plain,*/*',
  },
  redirect: 'follow',
})
const body = await res.text()
console.log(`STATUS ${res.status} ${res.statusText} bytes=${body.length} final=${res.url}`)

function toMarkdown(html) {
  let s = html
  s = s.replace(/<script[\s\S]*?<\/script>/gi, '')
  s = s.replace(/<style[\s\S]*?<\/style>/gi, '')
  s = s.replace(/<noscript[\s\S]*?<\/noscript>/gi, '')
  s = s.replace(/<!--[\s\S]*?-->/g, '')
  s = s.replace(/<\/(p|div|li|tr|h[1-6]|pre|blockquote|table|section|article)>/gi, '\n')
  s = s.replace(/<br\s*\/?>/gi, '\n')
  s = s.replace(/<h([1-6])[^>]*>/gi, (_, n) => `\n${'#'.repeat(Number(n))} `)
  s = s.replace(/<li[^>]*>/gi, '- ')
  s = s.replace(/<t[dh][^>]*>/gi, ' | ')
  s = s.replace(/<code[^>]*>/gi, '`')
  s = s.replace(/<\/code>/gi, '`')
  s = s.replace(/<[^>]+>/g, '')
  s = s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
  s = s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n')
  return s.trim()
}

const md = `<!-- source: ${res.url} fetched ${new Date().toISOString()} -->\n\n` + toMarkdown(body)
if (out) {
  const fs = await import('node:fs/promises')
  await fs.writeFile(out, md, 'utf8')
  console.log(`WROTE ${out} chars=${md.length}`)
} else {
  console.log('---')
  console.log(md.slice(0, 12000))
}
