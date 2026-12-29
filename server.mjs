import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawn } from 'node:child_process'
import { openLibrary, fail } from './library.mjs'

const files = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['app.js', 'text/javascript'],
  '/app.css': ['app.css', 'text/css'],
  '/logo.svg': ['logo.svg', 'image/svg+xml'],
}
const host = '127.0.0.1'

async function payload(req) {
  let n = 0
  const parts = []
  for await (const part of req) {
    if ((n += part.length) > 48 * 1024 * 1024) fail(413, '单次保存内容过大，请分批保存图片')
    parts.push(part)
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString('utf8'))
  } catch {
    fail(400, '请求内容格式错误')
  }
}

// 本地服务仅公开编译后的界面、文章和图片。工作目录、Git 记录和其他文件不能被浏览。
export function makeServer(root = process.cwd(), site = join(root, '.local/web')) {
  const lib = openLibrary(root)
  const app = createServer(async (req, res) => {
    const port = req.socket.localPort
    const location = host + ':' + port
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    )
    res.setHeader('Referrer-Policy', 'no-referrer')
    const send = (data, type = 'application/json; charset=utf-8', code = 200) => {
      res.writeHead(code, { 'Content-Type': type })
      res.end(type.startsWith('application/json') ? JSON.stringify(data) : data)
    }
    try {
      if (req.headers.host !== location || req.headers['sec-fetch-site'] === 'cross-site')
        fail(403, '请从本地地址访问')
      const pathname = new URL(req.url, 'http://' + location).pathname
      if (req.method === 'GET') {
        if (Object.hasOwn(files, pathname)) {
          const [name, mime] = files[pathname]
          return send(readFileSync(join(site, name)), mime + '; charset=utf-8')
        }
        if (pathname === '/api/library') return send({ docs: lib.scan() })
        if (pathname === '/api/info') return send({ app: 'game-memoir' })
        if (pathname.startsWith('/media/')) {
          const { bytes, mime } = lib.image(decodeURIComponent(pathname.slice(7)))
          return send(bytes, mime)
        }
      }
      if (req.method === 'POST' && ['/api/create', '/api/save', '/api/append'].includes(pathname)) {
        if (
          req.headers.origin !== 'http://' + location ||
          req.headers['x-memoir'] !== '1' ||
          req.headers['content-type'] !== 'application/json'
        )
          fail(403, '请在本地页面内操作')
        const body = await payload(req)
        const doc = lib[pathname.slice(5)](body)
        const docs = lib.scan()
        let warning = ''
        try {
          lib.updateIndex(docs)
        } catch {
          warning = '内容已保存。首页目录更新失败，请检查 README.md。'
        }
        return send({ docs, id: doc.id, warning })
      }
      fail(404, '找不到内容')
    } catch (e) {
      if (!e.status) console.error(e)
      send(
        { error: e.status ? e.message : '读写失败，请检查文件状态和权限' },
        undefined,
        e.status || 500,
      )
    }
  })
  return app
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const port = Number(process.env.MEMOIR_PORT || 4317)
  const url = 'http://' + host + ':' + port + '/'
  const wantsOpen = process.argv.includes('--open')
  const launch = () => {
    console.log('游戏回忆录已打开  ' + url + '   使用 Ctrl+C 停止服务。')
    if (wantsOpen) {
      const program =
        process.platform === 'win32'
          ? 'rundll32.exe'
          : process.platform === 'darwin'
            ? 'open'
            : 'xdg-open'
      const args = process.platform === 'win32' ? ['url.dll,FileProtocolHandler', url] : [url]
      spawn(program, args, { windowsHide: true, stdio: 'ignore', detached: true })
        .on('error', () => console.log('请用浏览器访问 ' + url))
        .unref()
    }
  }
  const app = makeServer()
  app.on('error', async (e) => {
    if (e.code === 'EADDRINUSE') {
      const info = await fetch(url + 'api/info', { signal: AbortSignal.timeout(1500) })
        .then((r) => r.json())
        .catch(() => null)
      if (info?.app === 'game-memoir' && wantsOpen) return launch()
    }
    console.error('启动失败，请检查端口 ' + port, e.message)
    process.exitCode = 1
  })
  app.listen(port, host, launch)
}
