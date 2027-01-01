import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  mkdirSync,
  readFileSync,
  existsSync,
  symlinkSync,
} from 'node:fs'
import { openLibrary } from '../library.mjs'
import { makeServer } from '../server.mjs'
import { dimensions, parseTags, readGame, summarize, writeGame } from '../game.mjs'

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'memoir-test-'))
  t.after(() => {
    if (root.startsWith(join(tmpdir(), 'memoir-test-'))) rmSync(root, { recursive: true, force: true })
  })
  mkdirSync(join(root, 'notes'))
  writeFileSync(join(root, 'notes/inbox.md'), '# 随手记\n')
  writeFileSync(
    join(root, 'README.md'),
    '# 我的游戏\n\n<!-- index:start -->\n<!-- index:end -->\n\n尾注\n',
  )
  return { root, lib: openLibrary(root) }
}

test('目录从文件生成，只替换链接区域，内容只写一份', (t) => {
  const { lib, root } = fixture(t)
  const first = lib.create({ kind: 'games', title: '测试 游戏' })
  const second = lib.create({ kind: 'topics', title: '控制感' })
  assert.equal(first.id, 'games/测试-游戏/README.md')
  assert.throws(() => lib.create({ kind: 'games', title: '测试 游戏' }), { status: 409 })
  lib.save({ ...second, text: '# 自定目标\n\n不应出现在首页的内容\n' })
  assert.equal(lib.updateIndex(), false)
  assert.equal(lib.updateIndex(), true)
  const index = readFileSync(join(root, 'README.md'), 'utf8')
  assert.match(index, /自定目标/)
  assert.match(index, /尾注/)
  assert.doesNotMatch(index, /不应出现在首页的内容|控制感/)
  assert.equal(lib.scan().length, 3)
})

test('外部编辑优先，旧版本保存不会抹去新段落', (t) => {
  const { root, lib } = fixture(t)
  const doc = lib.create({ kind: 'games', title: 'Test' })
  writeFileSync(join(root, doc.id), '# Test\n\n刚写的文字\n')
  assert.throws(() => lib.save({ ...doc, text: '# Test\n\n旧稿' }), { status: 409 })
  assert.match(lib.document(doc.id).text, /刚写的文字/)
  lib.append({ id: doc.id, note: '第一次\n想到了什么' })
  lib.append({ id: doc.id, note: '另一条想法' })
  const latest = lib.document(doc.id).text
  assert.equal(latest.match(/^## 随手记$/gm).length, 1)
  assert.match(latest, /刚写的文字[\s\S]*另一条想法/)
  assert.throws(() => lib.save({ ...doc, text: '删掉了标题' }), { status: 400 })
})

test('旧稿和可选资料往返保留正文原样，含斜体信息、额外空行、图文和随手记', () => {
  const data = { category: '小队与战术', gameplay: ['战棋', '地形战术'], scores: { 核心玩法: 9, 交互反馈: 6 } }
  assert.deepEqual(parseTags('战棋、地形战术, 战棋，地形战术'), data.gameplay)
  for (const body of [
    '# 测试\n\n*原名 · 童年*\n\n## 标题\n\n[文字](../other/README.md)\n',
    '# 测试\n\n\n\n介绍。\n\n![图](images/one.png)\n\n## 随手记\n\n- 备注\n',
    '# 测试\n\n只有一句话。\n',
  ]) {
    assert.equal(readGame(body).body, body)
    const text = writeGame(body, data)
    assert.doesNotMatch(text, /综合分|7\.5/)
    assert.deepEqual(readGame(text), { ...data, issue: '', body })
    assert.equal(writeGame(readGame(text).body, data), text)
    assert.equal(writeGame(body, readGame(body)), body)
  }
})

test('空白不算零分，单项即均分，按实际分项等权计算，忽略伪造的总分和无效值', () => {
  assert.deepEqual(summarize({}), { mean: null, count: 0 })
  assert.deepEqual(summarize({ 核心玩法: 1, 开发启发: 0, 综合分: 9 }), { mean: 1, count: 1 })
  assert.deepEqual(summarize({ 核心玩法: 9, 交互反馈: 6, 个人共鸣: 12 }), { mean: 7.5, count: 2 })
  assert.deepEqual(summarize(Object.fromEntries(dimensions.map(([name], i) => [name, i + 1]))),
    { mean: 3.5, count: 6 })
  assert.equal(summarize({ 核心玩法: 10, 节奏设计: 9, 开发启发: 10 }).mean.toFixed(1), '9.7')
})

test('分类目录与综合分从文章派生，禁止无效评分覆盖原文，允许撤销分项', (t) => {
  const { lib, root } = fixture(t)
  const doc = lib.create({ kind: 'games', title: '战术测试' })
  const info = { category: '小队与战术', gameplay: ['地形战术'], scores: { 核心玩法: 8, 开发启发: 9 } }
  const saved = lib.save({ ...doc, text: writeGame(doc.text, info) })
  lib.updateIndex()
  const home = () => readFileSync(join(root, 'README.md'), 'utf8')
  assert.match(home(), /### 小队与战术（1）[\s\S]+战术测试[\s\S]+综合 8\.5（已评 2\/6）/)
  for (const pair of ['综合分 9', '核心玩法 0', '核心玩法 8 · 核心玩法 9', '个人共鸣 11', '节奏设计 1.5', '操作 5']) {
    assert.throws(() => lib.save({ ...saved, text: '# 测试\n\n**分项评分** ' + pair + '\n' }), { status: 400 })
  }
  assert.equal(lib.document(doc.id).text, saved.text)
  const cleared = lib.save({ ...saved, text: writeGame(doc.text, { ...info, scores: {} }) })
  assert.doesNotMatch(cleared.text, /分项评分/)
  lib.updateIndex()
  assert.doesNotMatch(home(), /综合|已评/)
  assert.equal(readGame(cleared.text).category, info.category)
})

test('多次记开发笔记只追加到游戏的同一小节，不改随手记和原评分', (t) => {
  const { lib } = fixture(t)
  const doc = lib.create({ kind: 'games', title: '开发笔记测试' })
  lib.save({ ...doc, text: '# 测试\n\n**分项评分** 开发启发 7\n\n原文\n' })
  lib.append({ id: doc.id, reference: true, note: '- **核心循环** 观察' })
  lib.append({ id: doc.id, note: '另一件事' })
  lib.append({ id: doc.id, reference: true, note: '- **可试的实验** 对照' })
  const saved = lib.document(doc.id).text
  assert.equal(saved.match(/^## 开发参考$/gm)?.length, 1)
  assert.match(saved, /原文[\s\S]*核心循环[\s\S]*可试的实验[\s\S]*## 随手记[\s\S]*另一件事/)
  assert.equal(readGame(saved).scores['开发启发'], 7)
  assert.throws(() => lib.append({ id: 'notes/inbox.md', reference: true, note: '无关' }), { status: 400 })
})

test('图片与正文一起入库，数据错误时原文不变', (t) => {
  const { lib, root } = fixture(t)
  const doc = lib.create({ kind: 'games', title: 'A' })
  const text = doc.text + '\n![图](images/test.png)\n'
  const name = 'images/test.png'
  assert.throws(() => lib.save({ ...doc, text, images: [{ name, data: 'MTIz' }] }), { status: 400 })
  assert.equal(lib.document(doc.id).text, doc.text)
  assert.equal(existsSync(join(root, 'games/a/images')), false)
  const data =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/w8AAwMCAO+jRZkAAAAASUVORK5CYII='
  lib.save({ ...doc, text, images: [{ name, data }] })
  const image = lib.image('games/a/' + name)
  assert.equal(image.mime, 'image/png')
  assert.equal(image.bytes.toString('base64'), data)
})

test('限制内容目录和图片类型，不读取目录联接', (t) => {
  const { root, lib } = fixture(t)
  for (const path of [
    '../README.md',
    'games/../README.md',
    'notes/..\\README.md',
    '.git/config',
    'notes/C:/test.md',
    'notes/file.md:stream.md',
  ]) {
    assert.throws(() => lib.document(path), { status: 400 })
  }
  assert.throws(() => lib.image('notes/inbox.md'), { status: 404 })
  symlinkSync(
    join(root, 'notes'),
    join(root, 'games'),
    process.platform === 'win32' ? 'junction' : 'dir',
  )
  assert.throws(() => lib.document('games/inbox.md'), { status: 400 })
  assert.equal(lib.scan().length, 1)
})

test('仅接受本机站点发起的写请求', async (t) => {
  const { root } = fixture(t)
  const server = makeServer(root)
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  const post = (origin) =>
    fetch(base + '/api/append', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', 'x-memoir': '1' },
      body: JSON.stringify({ id: 'notes/inbox.md', note: '记下这句话' }),
    })
  assert.equal((await post('https://example.org')).status, 403)
  assert.equal((await post(base)).status, 200)
  assert.equal((await fetch(base + '/.git/config')).status, 404)
  const response = await fetch(base + '/api/library')
  assert.match((await response.json()).docs[0].text, /记下这句话/)
})
