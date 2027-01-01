import {
  readFileSync,
  writeFileSync,
  readdirSync,
  lstatSync,
  mkdirSync,
  renameSync,
  existsSync,
  unlinkSync,
} from 'node:fs'
import { join, dirname, posix } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { categories, unfiled, readGame, summarize, dimensions } from './game.mjs'

export const kinds = { games: '游戏条目', topics: '设计专题', notes: '随手记' }
const digest = (data) => createHash('sha256').update(data).digest('hex')
const byName = new Intl.Collator('zh-CN', { numeric: true })
const cleanPart = (s) =>
  s && !/[\\/:*?"<>|\u0000-\u001f]|[. ]$|^\.|^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s)
export function fail(status, message) {
  throw Object.assign(new Error(message), { status })
}
const ensure = (ok, message) => {
  if (!ok) fail(400, message)
}
export const imageType = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
}
export const readText = (file) =>
  readFileSync(file, 'utf8')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
const slug = (title) =>
  title
    .normalize('NFC')
    .trim()
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70)
    .toLowerCase()
const getTitle = (text) => text.match(/^#\s+([^\n]+)/m)?.[1].trim()
const label = (title) => title.replace(/([\\\[\]*_<>])/g, '\\$1')
const href = (name) =>
  name
    .split('/')
    .map((x) => encodeURIComponent(x).replace(/\(/g, '%28').replace(/\)/g, '%29'))
    .join('/')

// 限定所有读写都在内容目录内，防止通过路径、软链接或 Windows 目录联接跳到别处。
function safePath(root, id) {
  ensure(typeof id === 'string' && id.length < 450, '路径太长或格式不正确')
  const parts = id.split('/')
  ensure(
    Object.hasOwn(kinds, parts[0]) && parts.length >= 2 && parts.every(cleanPart),
    '请使用内容目录里的相对路径',
  )
  let target = root
  for (const part of parts) {
    target = join(target, part)
    ensure(!lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink(), '内容目录不支持符号链接')
  }
  return target
}

function atomicWrite(file, text) {
  const tmp = file + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(tmp, text, { flag: 'wx', flush: true })
    renameSync(tmp, file)
  } finally {
    if (existsSync(tmp)) unlinkSync(tmp)
  }
}

function checkImage(bytes, ext) {
  if (bytes.length > 15 * 1024 * 1024) fail(413, '单张图片请控制在 15 MB 内')
  const type = bytes.toString('hex', 0, 12)
  const valid = {
    png: type.startsWith('89504e470d0a1a0a'),
    jpg: type.startsWith('ffd8ff'),
    gif: /^47494638(37|39)61/.test(type),
    webp: /^52494646.{8}57454250/.test(type),
    avif: /^.{8}66747970617669(66|73)/.test(type),
  }
  ensure(valid[ext], '图片格式不正确，请使用 PNG、JPEG、WebP、GIF 或 AVIF')
}

export function openLibrary(root) {
  function document(id) {
    const file = safePath(root, id)
    ensure(id.endsWith('.md'), '仅支持 Markdown 文件')
    if (!existsSync(file)) fail(404, '条目已被移动或删除')
    const text = readText(file)
    const kind = id.split('/')[0]
    const title =
      getTitle(text) ||
      (posix.basename(id) === 'README.md'
        ? posix.basename(posix.dirname(id))
        : posix.basename(id, '.md'))
    return { id, kind, title, text, rev: digest(text) }
  }

  function scan() {
    const docs = []
    function visit(folder) {
      const file = join(root, folder)
      if (!existsSync(file) || lstatSync(file).isSymbolicLink()) return
      for (const entry of readdirSync(file, { withFileTypes: true })) {
        if (!cleanPart(entry.name) || entry.isSymbolicLink()) continue
        const id = folder + '/' + entry.name
        if (entry.isDirectory()) visit(id)
        else if (entry.isFile() && id.endsWith('.md')) docs.push(document(id))
      }
    }
    Object.keys(kinds).forEach(visit)
    return docs.sort((a, b) => byName.compare(a.title, b.title) || a.id.localeCompare(b.id))
  }

  // 根目录只派生分类索引和计算结果。保留占位注释之外的手写内容，不存储第二份正文。
  function updateIndex(docs = scan(), check = false) {
    const path = join(root, 'README.md')
    const index = readText(path)
    const start = '<!-- index:start -->',
      end = '<!-- index:end -->'
    const i = index.indexOf(start),
      j = index.indexOf(end)
    if (i < 0 || j < i || lstatSync(path).isSymbolicLink()) fail(409, 'README 目录标记缺失，请检查文件')
    const sections = [start]
    const link = (d) => '- [' + label(d.title) + '](' + href(d.id) + ')'
    const games = docs.filter((d) => d.kind === 'games')
      .map((doc) => ({ doc, info: readGame(doc.text) }))
    if (games.length) sections.push('## 游戏条目')
    for (const category of [...categories, unfiled]) {
      const rows = games.filter(({ info }) => (info.category || unfiled) === category)
      if (!rows.length) continue
      sections.push('### ' + category + '（' + rows.length + '）\n\n' + rows.map(({ doc, info }) => {
        const { mean, count } = summarize(info.scores)
        const rating = mean === null ? '' : ' · 综合 ' + mean.toFixed(1) + '（已评 ' + count + '/' + dimensions.length + '）'
        return link(doc) + rating
      }).join('\n'))
    }
    const topics = docs.filter((d) => d.kind === 'topics')
    if (topics.length) sections.push('## ' + kinds.topics + '\n\n' + topics.map(link).join('\n'))
    const extra = docs.filter((d) => d.kind === 'notes' && d.id !== 'notes/inbox.md')
    if (extra.length)
      sections.push(
        '## 其他笔记\n\n' +
          extra.map(link).join('\n'),
      )
    const next = index.slice(0, i) + sections.join('\n\n') + '\n\n' + index.slice(j)
    if (index !== next && !check) atomicWrite(path, next)
    return index === next
  }

  function save({ id, rev, text, images = [] }) {
    ensure(
      typeof text === 'string' && text.length <= 1_500_000 && getTitle(text),
      '请保留 Markdown 一级标题，内容不超过 150 万字',
    )
    const current = document(id)
    if (rev !== current.rev) fail(409, '文件已被其他编辑器改动。你的草稿还在，请先对照磁盘版本。')
    if (current.kind === 'games') {
      const { issue } = readGame(text.replace(/\r\n/g, '\n'))
      ensure(!issue, issue)
    }
    const file = safePath(root, id)
    ensure(Array.isArray(images), '图片列表无效')
    const queue = images.map(({ name, data }) => {
      const match = /^images\/[a-z0-9-]{1,90}\.(png|jpg|gif|webp|avif)$/.exec(name)
      ensure(match && typeof data === 'string' && text.includes(name), '图片名称或引用无效')
      const bytes = Buffer.from(data, 'base64')
      checkImage(bytes, match[1])
      const path = safePath(root, posix.dirname(id) + '/' + name)
      if (existsSync(path) && !bytes.equals(readFileSync(path))) fail(409, '图片同名，请重新插入')
      return { path, bytes }
    })
    // 图片与正文一起提交。取消编辑不会留下未引用的新图片。
    for (const { path, bytes } of queue) {
      mkdirSync(dirname(path), { recursive: true })
      if (!existsSync(path)) writeFileSync(path, bytes, { flag: 'wx' })
    }
    if (digest(readText(file)) !== rev) fail(409, '文件在保存期间发生了变动，请对照修改')
    const next = text.replace(/\r\n/g, '\n').replace(/\n*$/, '\n')
    if (next !== current.text) atomicWrite(file, next)
    return document(id)
  }

  function create({ kind, title }) {
    ensure(
      ['games', 'topics'].includes(kind) &&
        typeof title === 'string' &&
        title.trim() &&
        title.length <= 90 &&
        !/[\r\n]/.test(title),
      '请填写不超过 90 字的标题',
    )
    const key = slug(title)
    const id = kind + '/' + (cleanPart(key) ? key : 'entry-' + randomUUID().slice(0, 6)) + '/README.md'
    const file = safePath(root, id)
    if (existsSync(file) || scan().some((d) => d.kind === kind && d.title === title.trim()))
      fail(409, '已有同名条目，请换个名字或直接编辑原条目')
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, '# ' + title.trim() + '\n', { flag: 'wx' })
    return document(id)
  }

  function append({ id, note, reference = false }) {
    ensure(typeof note === 'string' && note.trim() && note.length < 50000, '请写下要记住的内容')
    const doc = document(id)
    // 开发观察直接追加到原文章节，下一次可用普通编辑器继续改，不另建一份笔记。
    if (reference) {
      ensure(doc.kind === 'games', '请选择一篇游戏条目')
      const title = '## 开发参考'
      const lines = doc.text.trimEnd().split('\n')
      let start = lines.findIndex((line) => line.trimEnd() === title)
      if (start < 0) {
        lines.push('', title)
        start = lines.length - 1
      }
      let end = start + 1
      while (end < lines.length && !/^#{1,2} /.test(lines[end])) end++
      const before = lines.slice(0, end).join('\n').trimEnd()
      const after = lines.slice(end).join('\n')
      return save({ ...doc, text: before + '\n\n' + note.trim() + (after ? '\n\n' + after : '') + '\n' })
    }
    const when = new Date().toLocaleDateString('sv-SE')
    const title = '## 随手记'
    const lines = doc.text.trimEnd().split('\n')
    const last = lines.filter((x) => /^## /.test(x)).at(-1)
    const heading = id === 'notes/inbox.md' || last === title ? '' : '\n\n' + title
    const item = '- ' + when + '　' + note.trim().replace(/\n/g, '\n  ')
    return save({ ...doc, text: lines.join('\n') + heading + '\n\n' + item })
  }

  function image(id) {
    const file = safePath(root, id)
    const ext = posix.extname(id).toLowerCase()
    if (!Object.hasOwn(imageType, ext) || !existsSync(file) || !lstatSync(file).isFile())
      fail(404, '没有找到图片')
    return { bytes: readFileSync(file), mime: imageType[ext] }
  }
  return { scan, document, updateIndex, create, save, append, image }
}
