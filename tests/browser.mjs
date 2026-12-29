import { chromium } from 'playwright-core'
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  existsSync,
  readdirSync,
  mkdirSync,
  rmSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { makeServer } from '../server.mjs'

const path = mkdtempSync(join(tmpdir(), 'game-memoir-ui-'))
const output = resolve('.local/tests')
mkdirSync(output, { recursive: true })
const server = makeServer(path, resolve('.local/web'))
const file = (id) => join(path, id)
const md = (id) => readFileSync(file(id), 'utf8')
let browser
let page
try {
  // 测试不依赖任何真实回忆。即使用户移除示例或添加私人图片，测试仍可独立运行。
  const sample = 'games/first/README.md'
  const fixture = {
    'README.md': '# 测试库\n\n<!-- index:start -->\n<!-- index:end -->\n',
    [sample]:
      '# 旅行测试\n\n*童年 · 原型*\n\n测试导语。\n\n![图片](images/home.png)\n\n## 玩法\n\n**乘船。** 有[路线](../../topics/route/README.md)可以挑。[资料](https://example.org/)\n',
    'topics/route/README.md': '# 路线\n\n[出发](../../games/first/README.md)\n',
    'notes/inbox.md': '# 随手记\n',
    'games/first/images/home.png': Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/w8AAwMCAO+jRZkAAAAASUVORK5CYII=',
      'base64',
    ),
  }
  for (const [id, data] of Object.entries(fixture)) {
    mkdirSync(join(file(id), '..'), { recursive: true })
    writeFileSync(file(id), data)
  }
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = 'http://127.0.0.1:' + server.address().port
  const executablePath =
    process.env.BROWSER_PATH ||
    [
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      '/usr/bin/chromium',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ].find(existsSync)
  browser = await chromium.launch({ executablePath, headless: true })
  page = await browser.newPage({ viewport: { width: 1440, height: 1024 }, locale: 'zh-CN' })
  page.setDefaultTimeout(4500)
  const errors = []
  page.on('pageerror', (e) => {
    console.error(e)
    errors.push(e.message)
  })
  page.on('response', (r) => {
    if (r.status() >= 400 && !(r.status() === 409 && r.url().endsWith('/api/save')))
      errors.push(r.status() + ' ' + r.url())
  })
  const shot = async (name) => page.screenshot({ path: join(output, name + '.png') })
  const role = (name, r = 'button') => page.getByRole(r, { name, exact: true })
  const click = (name) => role(name).click()
  const wait = async (s) => page.locator(s).first().waitFor()
  const fit = async () =>
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const open = (id) => page.goto(base + '/#' + encodeURIComponent(id))
  await page.goto(base)
  await wait('article h1')
  const first = page.locator('article h1')
  await open(sample)
  await page.locator('.rail img').evaluate((img) => img.decode())
  assert.equal(await first.innerText(), '旅行测试')
  await shot('test-reader')
  await fit()
  await page.locator('.rail figure button').click()
  await wait('dialog .full-img')
  await page.keyboard.press('Escape')
  await page.locator('.reading a').first().click()
  await role('路线', 'heading').waitFor()
  await page.locator('.reading a').first().click()
  await role('旅行测试', 'heading').waitFor()
  await page.keyboard.press('Control+k')
  await page.locator('dialog input').fill('乘船')
  await page.keyboard.press('Enter')
  await click('图片集')
  await wait('.album img')
  await page.locator('.album a').first().click()
  await click('编辑')
  await wait('.draft')
  await shot('test-editor')
  await page.locator('.draft').click()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.insertText('这段随记只出现在测试目录。')
  await page.keyboard.press('Control+s')
  await wait('.reading')
  for (const segment of [
    '这段随记',
    '[路线](../../topics/route/README.md)',
    '(images/home.png)',
    'https://example.org',
    '**乘船。**',
  ])
    assert.ok(md(sample).includes(segment), segment)
  await click('记一笔')
  await page.locator('dialog textarea').fill('自动测试的新记忆')
  await click('记下来')
  await page
    .getByText(/自动测试的新记忆/)
    .first()
    .waitFor()
  assert.match(md(sample), /自动测试的新记忆/)
  await click('新建条目')
  await page.locator('dialog input').fill('第二款 游戏')
  await click('创建并编辑')
  await wait('.draft')
  const second = 'games/第二款-游戏/README.md'
  assert.match(md('README.md'), /第二款 游戏/)
  await page.locator('.draft').click()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.insertText('配一张图片看看')
  await page.keyboard.press('Enter')
  await page.locator('input[type=file]').setInputFiles(file('games/first/images/home.png'))
  await page.locator('.draft img').evaluate((img) => img.decode())
  await page.locator('.draft img').click()
  await page.getByLabel('图注').fill('新图注')
  await click('保存')
  await wait('.reading')
  assert.match(md(second), /!\[新图注\]\(images\/.+\.png\)/)
  assert.equal(readdirSync(file('games/第二款-游戏/images')).length, 1)
  await page.reload()
  await page.locator('.rail img').evaluate((img) => img.decode())
  // 剪贴板和拖拽都经过同一个导入流程，取消后不应留下图片或编辑内容。
  await click('编辑')
  await wait('.draft')
  await page.locator('.draft').click()
  await page.keyboard.press('Control+End')
  for (const action of ['paste', 'drop']) {
    await page.locator('.draft').evaluate(async (node, type) => {
      const data = new DataTransfer()
      const picture = await fetch(node.querySelector('img').src).then(r => r.blob())
      data.items.add(new File([picture], 'test.png', { type: 'image/png' }))
      const point = node.getBoundingClientRect()
      const event = type === 'paste'
        ? new ClipboardEvent(type, { clipboardData: data, bubbles: true, cancelable: true })
        : new DragEvent(type, { dataTransfer: data, clientX: point.left + 20, clientY: point.top + 60, bubbles: true, cancelable: true })
      node.dispatchEvent(event)
    }, action)
    assert.equal(await page.locator('.draft img').count(), action === 'paste' ? 2 : 3)
  }
  page.once('dialog', d => d.accept())
  await click('取消')
  await wait('.reading')
  assert.equal(readdirSync(file('games/第二款-游戏/images')).length, 1)
  await click('编辑')
  await click('Markdown')
  const source = page.locator('.source')
  await source.fill((await source.inputValue()) + '\n一份草稿\n')
  writeFileSync(file(second), md(second) + '\n外部编辑\n')
  await click('保存')
  await wait('.compare')
  assert.match(await source.inputValue(), /一份草稿/)
  assert.doesNotMatch(md(second), /一份草稿/)
  assert.match(md(second), /外部编辑/)
  await source.fill(md(second) + '\n已人工合并\n')
  await click('已对照，继续编辑')
  await click('保存')
  await wait('.reading')
  assert.match(md(second), /外部编辑[\s\S]*已人工合并/)
  writeFileSync(file(second), md(second) + '\n来自其他编辑器的段落\n')
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.getByText('来自其他编辑器的段落', { exact: true }).waitFor()
  await click('编辑')
  await page.locator('.draft').click()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  await click('插入链接')
  await page.getByLabel('选择条目').selectOption(sample)
  await click('保存')
  await wait('.reading')
  assert.ok(md(second).includes('[旅行测试](../first/README.md)'))
  await open(sample)
  await role('旅行测试', 'heading').waitFor()
  await page.reload()
  for (const width of [1280, 1024, 800, 390, 320]) {
    await page.setViewportSize({ width, height: 850 })
    await role('旅行测试', 'heading').waitFor()
    await fit()
    if ([1280, 390].includes(width)) await shot('test-read-' + width)
  }
  await click('展开导航')
  await click('全部条目')
  await wait('.index-item')
  await fit()
  assert.deepEqual(errors, [])
  console.log(
    'PASS · reader / search / editor / link / upload / paste / drop / cancel / note / conflict / external change / responsive',
  )
} catch (e) {
  if (page) await page.screenshot({ path: join(output, 'failed.png') }).catch(() => {})
  throw e
} finally {
  if (browser) await browser.close()
  server.close()
  if (path.startsWith(join(tmpdir(), 'game-memoir-ui-'))) rmSync(path, { recursive: true, force: true })
}
