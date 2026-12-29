import { openLibrary } from '../library.mjs'
const lib = openLibrary(process.cwd())
const check = process.argv.includes('--check')
const docs = lib.scan()
if (!lib.updateIndex(docs, check) && check) {
  console.error('请运行 npm run index 更新 GitHub 首页目录')
  process.exitCode = 1
} else console.log('首页目录已同步，共 ' + docs.length + ' 篇 Markdown。')
