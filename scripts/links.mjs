import { existsSync, readdirSync, statSync } from 'node:fs'
import { posix } from 'node:path'
import { openLibrary, readText } from '../library.mjs'

const library = openLibrary(process.cwd())
const failures = []
const files = [
  'README.md',
  'AGENTS.md',
  'docs/guide.md',
  'docs/artwork.md',
  ...library.scan().map((d) => d.id),
]
let count = 0
for (const file of files) {
  let fence = false
  const lines = readText(file).split('\n')
  for (const [n, line] of lines.entries()) {
    if (/^\s*(```|~~~)/.test(line)) {
      fence = !fence
      continue
    }
    if (fence) continue
    const content = line.replace(/`[^`]*`/g, '')
    for (const m of content.matchAll(/(!?)\[[^\]]*\]\(\s*(?:<([^>]+)>|([^\s)]+))/g)) {
      const href = m[2] || m[3]
      if (/^(?:https?:|mailto:|#)/i.test(href) && !m[1]) continue
      try {
        const id = posix.join(posix.dirname(file), decodeURIComponent(href.split('#')[0]))
        if (
          /^\.{2}(\/|$)/.test(id) ||
          /[\\:]/.test(id) ||
          href.startsWith('/') ||
          !existsSync(id) ||
          !statSync(id).isFile()
        )
          throw Error('目标不存在')
        let dir = '.'
        for (const name of id.split('/')) {
          if (!readdirSync(dir).includes(name)) throw Error('文件名大小写不一致')
          dir = posix.join(dir, name)
        }
        if (m[1]) library.image(id)
        count++
      } catch (err) {
        failures.push(file + ' #' + (n + 1) + ' ' + href + ' ' + err.message)
      }
    }
  }
}
if (failures.length) {
  console.error(failures.join('\n'))
  process.exitCode = 1
} else console.log('已检查 ' + files.length + ' 篇 Markdown，' + count + ' 个本地链接和图片。')
