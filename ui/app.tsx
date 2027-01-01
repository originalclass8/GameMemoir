import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  FileText,
  Gamepad2,
  Images,
  Inbox,
  LibraryBig,
  Lightbulb,
  PanelLeft,
  PenLine,
  Plus,
  Search,
  SquarePen,
  X,
  ChevronLeft,
  StickyNote,
  Menu,
  ArrowUpRight,
} from 'lucide-react'
import {
  type RecordDoc,
  type Entry,
  type Picture,
  type Reply,
  analyze,
  group,
  readRoute,
  request,
  route,
} from './content'
import { Reader, Collection } from './Reader'
import { Writer } from './Editor'
import { Catalog, CategoryTree } from './Catalog'
import './style.css'
import './games.css'

type Popup = 'new' | 'capture' | 'search' | 'zoom' | 'help' | 'insight'
const inbox = 'notes/inbox.md'
const pages: Record<string, string> = { all: '全部条目', gallery: '图片集', ...group, games: '游戏目录', reference: '开发参考' }

function Modal({
  title,
  children,
  close,
  wide = false,
}: {
  title: string
  children: ReactNode
  close: () => void
  wide?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = dialog.current!
    d.showModal()
    d.querySelector<HTMLElement>('[data-focus]')?.focus()
    const old = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      d.close()
      document.body.style.overflow = old
    }
  }, [])
  return (
    <dialog
      className={wide ? 'lightbox' : ''}
      ref={dialog}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div className="inner">
        <div className="modal-title">
          <h2>{title}</h2>
          <button className="icon" title="关闭" aria-label="关闭" onClick={close}>
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
function SearchBox({ docs, go }: { docs: Entry[]; go: (id: string) => void }) {
  const [term, setTerm] = useState('')
  const [focus, setFocus] = useState(0)
  const q = term.trim().toLocaleLowerCase()
  const results = docs
    .filter((d) => (d.title + d.text).toLocaleLowerCase().includes(q))
    .sort(
      (a, b) => Number(b.title.toLowerCase().includes(q)) - Number(a.title.toLowerCase().includes(q)),
    )
  return (
    <div
      onKeyDown={(e) => {
        if (['ArrowDown', 'ArrowUp'].includes(e.key) && results.length) {
          e.preventDefault()
          const idx = (focus + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length
          setFocus(idx)
          document.getElementById('match' + idx)?.scrollIntoView({ block: 'nearest' })
        }
        if (
          e.key === 'Enter' &&
          !e.nativeEvent.isComposing &&
          results[focus] &&
          e.target instanceof HTMLInputElement
        )
          go(results[focus].id)
      }}
    >
      <input
        data-focus
        aria-label="搜索内容"
        className="field"
        value={term}
        onChange={(e) => {
          setTerm(e.target.value)
          setFocus(0)
        }}
        placeholder="输入游戏名、关键词或一句回忆…"
      />
      <div className="results">
        {results.map((d, i) => {
          const start = Math.max(0, d.plain.toLowerCase().indexOf(q) - 12)
          return (
            <button
              id={'match' + i}
              className={i === focus ? 'result active' : 'result'}
              key={d.id}
              onClick={() => go(d.id)}
            >
              <strong>{d.title}</strong>
              <small>{group[d.kind]}</small>
              <span>
                {start ? '…' : ''}
                {d.plain.slice(start, start + 60).trim() || d.tags.join(' · ')}
              </span>
            </button>
          )
        })}
        {!results.length && <p className="hint">没有找到相关内容</p>}
      </div>
    </div>
  )
}
function Compose({
  mode,
  docs,
  current,
  startKind,
  submit,
  close,
}: {
  mode: 'new' | 'capture'
  docs: Entry[]
  current?: Entry
  startKind: string
  submit: (r: Reply) => void
  close: () => void
}) {
  const capture = mode === 'capture'
  const [value, setValue] = useState('')
  const [dest, setDest] = useState(capture ? current?.id || inbox : startKind)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  function cancel() {
    if (!busy && (!value.trim() || confirm('放弃这段还没有保存的文字？'))) close()
  }
  async function run() {
    if (busy || !value.trim()) return
    setBusy(true)
    try {
      submit(
        capture
          ? await request('append', { id: dest, note: value })
          : await request('create', { kind: dest, title: value }),
      )
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Modal title={capture ? '随手记一笔' : '新建条目'} close={cancel}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void run()
        }}
      >
        {capture ? (
          <textarea
            data-focus
            className="field"
            aria-label="随记内容"
            placeholder="想起什么就写什么，之后再整理…"
            rows={5}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) void run()
            }}
          />
        ) : (
          <input
            data-focus
            className="field"
            aria-label="条目标题"
            placeholder="条目标题"
            maxLength={90}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        )}
        <label className="select-row">
          {capture ? '记到' : '类型'}
          <select
            aria-label={capture ? '记到' : '类型'}
            value={dest}
            onChange={(e) => setDest(e.target.value)}
          >
            {capture ? (
              docs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.id === inbox ? '随手记（稍后整理）' : d.title}
                </option>
              ))
            ) : (
              <>
                <option value="games">游戏条目</option>
                <option value="topics">设计专题</option>
              </>
            )}
          </select>
        </label>
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="quiet" onClick={cancel}>
            取消
          </button>
          <button className="primary" disabled={busy || !value.trim()}>
            {capture ? '记下来' : '创建并编辑'}
            <ArrowRight size={16} />
          </button>
        </div>
      </form>
    </Modal>
  )
}

const questions = [
  ['核心循环', '玩家反复做什么？结果怎样引出下一次选择？'],
  ['设计亮点', '哪一个操作或反馈让你眼前一亮？'],
  ['设计问题', '哪个瞬间让人犹豫、误解或失去兴趣？'],
  ['原因猜想', '哪条规则、限制或信息可能造成了这种感受？'],
  ['可借鉴的做法', '换成自己的游戏，保留什么、改掉什么？'],
  ['适用场景', '适合哪种玩家、阶段或玩法？什么时候会失效？'],
  ['可试的实验', '用最小原型改变哪一个条件，观察什么行为？'],
]

function Insight({ entry, submit, close }: { entry: Entry; submit: (r: Reply) => void; close: () => void }) {
  const [values, setValues] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const note = questions.flatMap(([name]) => {
    const value = values[name]?.trim()
    return value ? ['- **' + name + '**　' + value.replace(/\n/g, '\n  ')] : []
  }).join('\n')
  function cancel() {
    if (!busy && (!note || confirm('放弃这次未保存的观察？'))) close()
  }
  async function add() {
    if (!note || busy) return
    setBusy(true)
    try {
      submit(await request('append', { id: entry.id, reference: true, note }))
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Modal title="记开发笔记" close={cancel}>
      <p className="insight-intro">《{entry.title}》 · 只写想起的部分，留空的项不会写入。</p>
      <form className="insight-form" onSubmit={(e) => { e.preventDefault(); void add() }}>
        {questions.map(([name, prompt]) => (
          <label key={name}>{name}
            <textarea className="field" rows={2} placeholder={prompt} value={values[name] || ''}
              disabled={busy} onChange={(e) => setValues({ ...values, [name]: e.target.value })} />
          </label>
        ))}
        {error && <p role="alert" className="notice">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="quiet" disabled={busy} onClick={cancel}>取消</button>
          <button type="submit" className="primary" disabled={!note || busy}>保存到正文</button>
        </div>
      </form>
    </Modal>
  )
}

function App() {
  const [docs, setDocs] = useState<Entry[]>([])
  const [status, setStatus] = useState('正在读取本地文件…')
  const [page, setPage] = useState(readRoute)
  const [draft, setDraft] = useState<RecordDoc>()
  const [profile, setProfile] = useState(false)
  const catalogScroll = useRef(0)
  const [dirty, setDirty] = useState(false)
  const [popup, setPopup] = useState<Popup>()
  const [kind, setKind] = useState('games')
  const [photo, setPhoto] = useState<Picture>()
  const [msg, setMsg] = useState('')
  const [fold, setFold] = useState<string[]>([])
  const [collapsed, setCollapsed] = useState(false)
  const [mobile, setMobile] = useState(false)
  const signature = useRef('')
  const loading = useRef(0)
  const actual = page || 'games'
  const [view, query] = actual.split('?')
  const filters = new URLSearchParams(query)
  const catalog = view === 'games' || view === 'reference'
  const doc = docs.find((d) => d.id === actual)
  const pictures = docs.flatMap((d) => d.pictures)
  const currentPic = pictures.findIndex(
    (pic) => pic.id === photo?.id && pic.src === photo.src && pic.alt === photo.alt,
  )
  const stepPhoto = (direction: number) =>
    setPhoto(pictures[(currentPic + direction + pictures.length) % pictures.length])
  function receive(data: Reply) {
    const key = data.docs.map((d) => d.id + '#' + d.rev).join('|')
    if (key !== signature.current || !key) {
      const prepared = data.docs.map((d) => ({ ...d, ...analyze(d) }))
      setDocs(prepared)
      signature.current = key
    }
    setStatus('')
  }
  async function refresh() {
    const seq = ++loading.current
    try {
      const result = await request()
      if (seq === loading.current) receive(result)
    } catch {
      if (seq === loading.current) setStatus('连不上本地资料库，请重新启动「打开回忆录.cmd」。')
    }
  }
  function filterCatalog(id: string, replace = false) {
    if (id === actual) return
    if (replace) history.replaceState(null, '', route(id))
    else history.pushState(null, '', route(id))
    setPage(id)
    if (!replace) window.scrollTo(0, 0)
  }
  function edit(entry: Entry, showProfile = false) {
    catalogScroll.current = window.scrollY
    setProfile(showProfile)
    setDraft(entry)
    window.scrollTo(0, 0)
  }
  function open(id: string, editing = false) {
    if (dirty && !editing && !confirm('离开后将丢弃未保存的编辑，确定离开？')) return
    if (!editing) {
      setDirty(false)
      setDraft(undefined)
    }
    setPopup(undefined)
    setMobile(false)
    if (readRoute() !== id) history.pushState(null, '', route(id))
    setPage(id)
    window.scrollTo(0, 0)
  }
  function apply(result?: Reply, mode: 'new' | 'capture' | 'save' = 'save') {
    ++loading.current
    setDirty(false)
    setPopup(undefined)
    if (!result) {
      setDraft(undefined)
      if (catalog) requestAnimationFrame(() => window.scrollTo(0, catalogScroll.current))
      void refresh()
      return
    }
    receive(result)
    setMsg(
      result.warning ||
        (mode === 'capture'
          ? '随记已写入 Markdown'
          : mode === 'new'
            ? '已创建条目'
            : '已保存到本地 Markdown'),
    )
    if (mode === 'new') {
      setProfile(false)
      setDraft(result.docs.find((d) => d.id === result.id))
      open(result.id, true)
    } else if (mode === 'save' && catalog && draft) {
      setDraft(undefined)
      requestAnimationFrame(() => window.scrollTo(0, catalogScroll.current))
    } else {
      setDraft(undefined)
      history.replaceState(null, '', route(result.id))
      setPage(result.id)
      window.scrollTo(0, 0)
    }
  }
  function create(k = 'games') {
    setKind(k)
    setPopup('new')
    setMobile(false)
  }
  useEffect(() => {
    void refresh()
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, 4500)
    window.addEventListener('focus', refresh)
    return () => {
      clearInterval(id)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  useEffect(() => {
    if (msg) {
      const t = setTimeout(() => setMsg(''), 3500)
      return () => clearTimeout(t)
    }
  }, [msg])
  useEffect(() => {
    function routeUpdated() {
      const dest = readRoute()
      if (dirty && !confirm('离开后将丢弃未保存的编辑，确定离开？')) {
        history.replaceState(null, '', route(actual))
        return
      }
      setPage(dest)
      setDraft(undefined)
      setPopup(undefined)
      setMobile(false)
      window.scrollTo(0, 0)
    }
    function keydown(e: KeyboardEvent) {
      if (popup === 'zoom') {
        if (e.key === 'ArrowLeft') stepPhoto(-1)
        if (e.key === 'ArrowRight') stepPhoto(1)
      }
      if (e.key === 'Escape' && !popup) setMobile(false)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !draft && !popup) {
        e.preventDefault()
        setPopup('search')
      }
    }
    function beforeLeave(e: BeforeUnloadEvent) {
      if (dirty) {
        e.preventDefault()
        e.returnValue = true
      }
    }
    window.addEventListener('hashchange', routeUpdated)
    window.addEventListener('keydown', keydown)
    window.addEventListener('beforeunload', beforeLeave)
    return () => {
      window.removeEventListener('hashchange', routeUpdated)
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('beforeunload', beforeLeave)
    }
  })
  const title = draft?.title || doc?.title || pages[view] || '未找到条目'
  useEffect(() => {
    document.title = title + ' · 游戏回忆录'
  }, [title])
  const zoom = (pic: Picture) => {
    setPhoto(pic)
    setPopup('zoom')
  }
  const close = () => setPopup(undefined)
  return (
    <div className={'shell' + (collapsed ? ' collapsed' : '') + (mobile ? ' mobile' : '')}>
      {mobile && <button className="scrim" aria-label="收起导航" onClick={() => setMobile(false)} />}
      <aside className="sidebar">
        <button className="brand" onClick={() => open('games')}>
          <img src="/logo.svg" alt="" />
          游戏回忆录
        </button>
        <button
          disabled={!!draft}
          onClick={() => {
            setMobile(false)
            setPopup('search')
          }}
          className="find"
        >
          <Search size={16} />
          搜索条目<kbd>Ctrl K</kbd>
        </button>
        <nav className="main-nav" aria-label="浏览资料库">
          <button className={view === 'games' ? 'chosen' : ''} onClick={() => open('games')}>
            <Gamepad2 />游戏目录
          </button>
          <button className={view === 'reference' ? 'chosen' : ''} onClick={() => open('reference')}>
            <Lightbulb />开发参考
          </button>
          <button className={actual === 'all' ? 'chosen' : ''} onClick={() => open('all')}>
            <LibraryBig />
            全部条目
          </button>
          <button className={actual === 'gallery' ? 'chosen' : ''} onClick={() => open('gallery')}>
            <Images />
            图片集
          </button>
          <button className={actual === inbox ? 'chosen' : ''} onClick={() => open(inbox)}>
            <Inbox />
            随手记
          </button>
        </nav>
        <div className="tree">
          {(['games', 'topics', 'notes'] as const).map((k) => {
            const rows = docs.filter((d) => d.kind === k && d.id !== inbox)
            const closed = fold.includes(k)
            if (k === 'notes' && !rows.length) return null
            return (
              <section key={k}>
                <div className="tree-title">
                  <button
                    aria-expanded={!closed}
                    onClick={() => setFold(closed ? fold.filter((t) => t !== k) : [...fold, k])}
                  >
                    {closed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                    {k === 'notes' ? '其他笔记' : k === 'games' ? '游戏分类' : group[k]}
                  </button>
                  {k !== 'notes' && (
                    <button
                      aria-label={'新建' + group[k]}
                      disabled={!!draft}
                      title={'新建' + group[k]}
                      onClick={() => create(k)}
                    >
                      <Plus size={15} />
                    </button>
                  )}
                </div>
                {!closed && (k === 'games' ? (
                  <CategoryTree games={rows} current={doc} open={open}
                    page={view === 'reference' ? view : 'games'} active={filters.get('category') || ''} />
                ) : rows.map((d) => (
                    <button
                      key={d.id}
                      onClick={() => open(d.id)}
                      className={'leaf' + (actual === d.id ? ' chosen' : '')}
                      title={d.title}
                    >
                      {k === 'topics' ? <Lightbulb /> : <FileText />}
                      <span>{d.title}</span>
                    </button>
                  )))}
              </section>
            )
          })}
        </div>
        <div className="side-base">
          <button
            disabled={!!draft}
            className="primary new-button"
            onClick={() => create(actual === 'topics' ? 'topics' : 'games')}
          >
            <Plus size={17} />
            新建条目
          </button>
          <button className="help" onClick={() => setPopup('help')}>
            <CircleHelp size={16} />
            使用说明
          </button>
        </div>
      </aside>
      <main>
        {draft ? (
          <Writer doc={draft} docs={docs} done={apply} dirty={setDirty} showProfile={profile} />
        ) : (
          <>
            <header className="top">
              <button
                className="icon panel"
                aria-label="切换侧栏"
                title="切换侧栏"
                onClick={() => setCollapsed(!collapsed)}
              >
                <PanelLeft size={18} />
              </button>
              <button className="icon hamburger" aria-label="展开导航" onClick={() => setMobile(true)}>
                <Menu size={20} />
              </button>
              <div className="crumb">
                {doc && (
                  <>
                    <button onClick={() => open(doc.kind)}>{group[doc.kind]}</button>
                    <ChevronRight size={13} />
                  </>
                )}
                <span>{title}</span>
              </div>
              <div className="actions">
                <button className="quiet" onClick={() => setPopup('capture')} title="随手记一笔">
                  <StickyNote size={16} />
                  记一笔
                </button>
                {doc ? (
                  <button
                    className="outline"
                    onClick={() => edit(doc)}
                  >
                    <SquarePen size={15} />
                    编辑
                  </button>
                ) : (
                  <button
                    className="outline"
                    onClick={() => create(actual === 'topics' ? 'topics' : 'games')}
                  >
                    <Plus size={16} />
                    新建
                  </button>
                )}
              </div>
            </header>
            {status && (
              <p className="notice" role="status">
                {status}
                <button onClick={refresh}>重试</button>
              </p>
            )}
            {doc ? (
              <Reader key={actual} entry={doc} docs={docs} zoom={zoom} edit={() => edit(doc)}
                rate={() => edit(doc, true)} insight={() => setPopup('insight')} />
            ) : (
              !status &&
              (catalog ? (
                <Catalog docs={docs} page={view} filters={filters} update={filterCatalog}
                  rate={(entry) => edit(entry, true)} />
              ) : Object.hasOwn(pages, actual) ? (
                <Collection
                  docs={docs}
                  kind={actual}
                  zoom={zoom}
                  create={() => create(actual === 'topics' ? 'topics' : 'games')}
                />
              ) : (
                <div className="empty">
                  <h2>没有找到这篇条目</h2>
                  <button className="outline" onClick={() => open('all')}>
                    浏览全部条目
                  </button>
                </div>
              ))
            )}
          </>
        )}
      </main>
      {popup === 'search' && (
        <Modal title="搜索资料库" close={close}>
          <SearchBox docs={docs} go={open} />
        </Modal>
      )}
      {popup === 'insight' && doc?.kind === 'games' && (
        <Insight entry={doc} close={close} submit={apply} />
      )}
      {(popup === 'new' || popup === 'capture') && (
        <Compose
          mode={popup}
          startKind={kind}
          docs={docs}
          current={doc}
          close={close}
          submit={(r) => apply(r, popup)}
        />
      )}
      {popup === 'zoom' && photo && (
        <Modal wide title={photo.alt} close={close}>
          <img className="full-img" src={photo.src} alt={photo.alt} />
          <div className="photo-footer">
            <button onClick={() => open(photo.id)}>
              <BookOpen size={16} />
              {docs.find((d) => d.id === photo.id)?.title}
              <ArrowUpRight size={15} />
            </button>
            {pictures.length > 1 && (
              <div className="actions">
                <button aria-label="上一张" onClick={() => stepPhoto(-1)}>
                  <ChevronLeft />
                </button>
                {currentPic + 1} / {pictures.length}
                <button aria-label="下一张" onClick={() => stepPhoto(1)}>
                  <ChevronRight />
                </button>
              </div>
            )}
          </div>
        </Modal>
      )}
      {popup === 'help' && (
        <Modal title="使用说明" close={close}>
          <div className="guide">
            <h3>按玩法找游戏</h3>
            <p>在游戏目录里选分类、玩法和评分状态。点游戏旁的星号或条目里的「分类与评分」，可以修改标签和分项。只有已评项参与平均。</p>
            <h3>给下次开发留个线索</h3>
            <p>游戏正文后点「记开发笔记」，只写一条也可以。打开「开发参考」可对照相同玩法的游戏，按开发启发排序。</p>
            <h3>随口说，随手记</h3>
            <p>
              在这个项目里告诉 SkyDive
              想补到哪款游戏，或用「记一笔」直接写进条目。拿不准归哪儿时，先放进「随手记」。
            </p>
            <h3>放入截图和人物图</h3>
            <p>
              编辑时可拖入、粘贴或选择图片。点图片修改图注。开头第一张独立图片会显示在文章旁边，后面的图片跟随正文。
            </p>
            <h3>只有一份 Markdown</h3>
            <p>
              用 Ctrl + S 保存本地文件，Ctrl + K 搜索。SkyDive 改动后阅读页会自动刷新。提交并推送 Git
              后，GitHub 才会更新。
            </p>
          </div>
        </Modal>
      )}
      {msg && (
        <div role="status" className="toast">
          <Check size={15} />
          {msg}
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
