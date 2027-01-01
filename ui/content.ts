import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { readGame, summarize } from '../game.mjs'

export type Category = 'games' | 'topics' | 'notes'
export type RecordDoc = { id: string; kind: Category; title: string; rev: string; text: string }
export type Reply = { docs: RecordDoc[]; id: string; warning?: string }
export type Picture = { src: string; alt: string; id: string }
export const group = { games: '游戏条目', topics: '设计专题', notes: '随手记' }
export class RequestError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}
export async function request(action = 'library', body?: unknown): Promise<Reply> {
  const res = await fetch(
    '/api/' + action,
    body
      ? {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-memoir': '1' },
          body: JSON.stringify(body),
        }
      : { cache: 'no-store' },
  )
  const data = await res.json()
  if (!res.ok) throw new RequestError(res.status, data.error || '载入失败')
  return data
}
export const route = (id: string) => '#' + encodeURIComponent(id)
export function readRoute() {
  try {
    return decodeURIComponent(location.hash.slice(1))
  } catch {
    return ''
  }
}
export function relative(from: string, to: string) {
  const f = from.split('/').slice(0, -1),
    t = to.split('/')
  while (f.length && f[0] === t[0]) {
    f.shift()
    t.shift()
  }
  return (
    '../'.repeat(f.length) +
    t.map((s) => encodeURIComponent(s).replace(/\(/g, '%28').replace(/\)/g, '%29')).join('/')
  )
}
function resolveId(id: string, url: string) {
  try {
    if (!url || /^([a-z]+:|\/|\\)/i.test(url)) return ''
    const path = new URL(url, location.origin + '/media/' + id)
    return path.origin === location.origin && path.pathname.startsWith('/media/')
      ? decodeURIComponent(path.pathname.slice(7))
      : ''
  } catch {
    return ''
  }
}
export function media(id: string, url: string) {
  const name = resolveId(id, url)
  return name && /\.(webp|png|jpg|jpeg|gif|avif)$/i.test(name)
    ? '/media/' + name.split('/').map(encodeURIComponent).join('/')
    : ''
}
export function metaOf(text: string) {
  const first = text
    .trim()
    .replace(/^# +[^\n]*\n+/, '')
    .trimStart()
  const meta = first.match(/^\*([^*\n]+)\*\s*(?:\n|$)/)
  return meta
    ? meta[1]
        .split('·')
        .map((s) => s.trim())
        .filter(Boolean)
    : []
}

// Markdown 是唯一正文。这里只解析展示需要的章节、链接和图片，渲染结果不写入仓库。
export function analyze(doc: RecordDoc) {
  const { body, ...profile } = readGame(doc.kind === 'games' ? doc.text : '')
  const text = doc.kind === 'games' ? body : doc.text
  const parts = DOMPurify.sanitize(marked.parse(text, { async: false }), {
    RETURN_DOM_FRAGMENT: true,
    ALLOWED_TAGS: [
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'p',
      'em',
      'strong',
      'del',
      'br',
      'ul',
      'ol',
      'li',
      'a',
      'img',
      'code',
      'pre',
      'hr',
      'blockquote',
      'table',
      'thead',
      'tbody',
      'th',
      'tr',
      'td',
      'sup',
      'details',
      'summary',
      'input',
    ],
    ALLOWED_ATTR: ['src', 'href', 'alt', 'title', 'align', 'start', 'type', 'checked', 'disabled'],
    ALLOW_DATA_ATTR: false,
  })
  // 离线解析时不要让浏览器先按站点根目录请求尚未改写的相对图片。
  const div = document.implementation.createHTMLDocument('').createElement('div')
  if (parts) div.append(parts)
  if (div.firstElementChild?.matches('h1')) div.firstElementChild.remove()
  const tags = metaOf(text)
  if (tags.length && div.firstElementChild?.matches('p:has(>em:only-child)'))
    div.firstElementChild.remove()
  const sections: string[] = [],
    links: string[] = [],
    insights: string[] = [],
    pictures: Picture[] = []
  let cover: Picture | undefined
  for (const input of div.querySelectorAll('input')) {
    input.type = 'checkbox'
    input.disabled = true
  }
  for (const [i, h] of [...div.querySelectorAll('h2')].entries()) {
    h.id = 'section-' + i
    sections.push(h.innerText || h.textContent || '')
    // 复用老文章已有的分析段落，正文仍是唯一的笔记来源。
    if (/^(开发参考|开发笔记|玩法观察|核心玩法|核心循环|玩家循环|设计亮点|设计问题|给游戏开发的启发|可试的想法)/.test(sections[i])) {
      for (let el = h.nextElementSibling; el && el.tagName !== 'H2'; el = el.nextElementSibling) {
        const rows = el.matches('ul,ol') ? Array.from(el.children) : [el]
        for (const row of rows) if (row.textContent?.trim()) insights.push(row.textContent.trim())
      }
    }
  }
  for (const link of div.querySelectorAll('a')) {
    const href = link.getAttribute('href') || ''
    if (/^https?:\/\//i.test(href)) {
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
    } else if (href.startsWith('#')) {
      let n = -1
      try {
        n = sections.findIndex(
          (s) => s.toLowerCase().replace(/\s+/g, '-') === decodeURIComponent(href.slice(1)),
        )
      } catch {}
      if (n !== -1) {
        link.dataset.section = String(n)
        link.href = '#section-' + n
      } else link.removeAttribute('href')
    } else {
      const target = resolveId(doc.id, href)
      if (target.endsWith('.md')) {
        links.push(target)
        link.href = route(target)
      } else link.removeAttribute('href')
    }
  }
  for (const img of div.querySelectorAll('img')) {
    const src = media(doc.id, img.getAttribute('src') || '')
    if (!src) {
      img.replaceWith(document.createTextNode(img.alt || '未嵌入外部图片'))
      continue
    }
    const pic = { src, alt: img.alt || doc.title, id: doc.id }
    pictures.push(pic)
    const p = img.parentElement
    const inLead =
      p === div.firstElementChild ||
      (p?.previousElementSibling === div.firstElementChild && div.firstElementChild?.tagName === 'P')
    if (!cover && inLead && p?.tagName === 'P' && p.childNodes.length === 1) {
      cover = pic
      p.remove()
    } else {
      img.src = src
      img.loading = 'lazy'
      img.dataset.index = String(pictures.length - 1)
      img.tabIndex = 0
      img.setAttribute('role', 'button')
    }
  }
  return {
    tags, cover, pictures, links, sections, html: div.innerHTML, plain: div.textContent || '',
    profile, insights, rating: summarize(profile.scores),
  }
}
export type Entry = RecordDoc & ReturnType<typeof analyze>
