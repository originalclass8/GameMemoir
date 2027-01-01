import { useEffect, useRef, useState } from 'react'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Markdown } from '@tiptap/markdown'
import Image from '@tiptap/extension-image'
import { TableKit } from '@tiptap/extension-table'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Placeholder from '@tiptap/extension-placeholder'
import {
  Bold,
  Italic,
  Heading2,
  Heading3,
  Quote,
  List,
  ListOrdered,
  Link2,
  ImagePlus,
  Redo2,
  Undo2,
  Check,
  Trash2,
  Unlink2,
  type LucideIcon,
} from 'lucide-react'
import { media, relative, request, RequestError, type Entry, type RecordDoc, type Reply } from './content'
import { parseTags, readGame, validTag, writeGame } from '../game.mjs'
import { fieldsOf, GameForm } from './GameFields'

type Props = {
  doc: RecordDoc
  docs: Entry[]
  showProfile?: boolean
  done: (result?: Reply) => void
  dirty: (value: boolean) => void
}
type Pending = { name: string; blob: string; file: File }
const ext: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
}
function encodeFile(upload: Pending): Promise<{ name: string; data: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve({ name: upload.name, data: String(reader.result).split(',')[1] })
    reader.onerror = () => reject(new Error('图片读取失败'))
    reader.readAsDataURL(upload.file)
  })
}
const specialSyntax = (text: string) =>
  /^(---\s*$|<(?!!--)|<!--|\[[^\]]+\]: )|!\[\[|<\w+ [^>]+>|\[\^[^\]]+\]/m.test(text)

type Mode = 'visual' | 'markdown' | 'profile'
export function Writer({ doc, docs, done, dirty, showProfile }: Props) {
  const game = doc.kind === 'games'
  const [original] = useState(() => readGame(game ? doc.text : ''))
  const [mode, setMode] = useState<Mode>(() =>
    original.issue ? 'markdown' : showProfile && game ? 'profile' : specialSyntax(doc.text) ? 'markdown' : 'visual',
  )
  const source = mode === 'markdown'
  const [fields, setFields] = useState(() => fieldsOf(original))
  // 可视化编辑器只编辑正文。切到源码或保存时才将两个部分拼回同一份 Markdown。
  const [body, setBody] = useState(game && !source ? original.body : doc.text)
  const gameplay = parseTags(fields.tags)
  const invalidTag = !source && !gameplay.every(validTag)
  const canAttach = /^# +[^\n]+/.test(body)
  const text = game && !source && canAttach
    ? writeGame(body, { ...fields, gameplay }) : body
  const problem = !game ? '' : !canAttach ? '请在第一行保留 # 游戏名。若误删标题，可按 Ctrl+Z 撤销。'
    : invalidTag ? '每个玩法标签最多 30 字，请用顿号分隔，不要加入 Markdown 标记。'
    : source ? readGame(text).issue : ''
  const [base, setBase] = useState(doc)
  const [conflict, setConflict] = useState<RecordDoc>()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [link, setLink] = useState<string | null>(null)
  const [, redraw] = useState(0)
  const file = useRef<HTMLInputElement>(null)
  const pending = useRef(new Map<string, Pending>())
  const now = useRef<Editor | null>(null)
  const changed = text !== doc.text || invalidTag
  useEffect(() => {
    dirty(changed)
    return () => dirty(false)
  }, [changed])
  useEffect(
    () => () => {
      pending.current.forEach((p) => URL.revokeObjectURL(p.blob))
    },
    [],
  )

  function add(files: File[], pos?: number) {
    const editor = now.current
    if (!editor || busy) return
    setMessage('')
    const nodes = []
    for (const file of files) {
      const extension = ext[file.type]
      if (!extension || file.size > 15 * 1024 * 1024) {
        setMessage('请选择 15 MB 内的 PNG、JPEG、WebP、GIF 或 AVIF 图片。')
        continue
      }
      const name = 'images/' + crypto.randomUUID() + '.' + extension
      pending.current.set(name, { name, file, blob: URL.createObjectURL(file) })
      const alt = file.name.replace(/\.[^.]+$/, '').replace(/[[\]\\\n]/g, '')
      nodes.push({ type: 'image', attrs: { src: name, alt } })
    }
    if (nodes.length) {
      const chain = editor.chain().focus()
      if (pos !== undefined) chain.setTextSelection(pos)
      chain.insertContent(nodes).run()
    }
  }

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: false }, underline: false }),
      Markdown,
      TableKit,
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: '从记得最清楚的一件小事写起…' }),
      // 仅在显示时把相对路径转成预览地址，序列化始终输出同一条 GitHub 相对路径。
      Image.extend({
        renderHTML({ HTMLAttributes: attrs }) {
          const src = pending.current.get(attrs.src)?.blob || media(doc.id, attrs.src)
          return ['img', { ...attrs, src: src || undefined }]
        },
      }),
    ],
    content: source || specialSyntax(body) ? '' : body,
    contentType: 'markdown',
    editorProps: {
      attributes: {
        class: 'prose draft',
        role: 'textbox',
        'aria-label': '可视化正文',
        'aria-multiline': 'true',
      },
      handlePaste: (_v, e) => {
        const images = Array.from(e.clipboardData?.files || []).filter((f) =>
          f.type.startsWith('image/'),
        )
        if (!images.length) return false
        add(images)
        return true
      },
      handleDrop: (v, e, _slice, moved) => {
        const files = Array.from(e.dataTransfer?.files || [])
        if (moved || !files.length) return false
        e.preventDefault()
        add(files, v.posAtCoords({ left: e.clientX, top: e.clientY })?.pos)
        return true
      },
    },
    onUpdate: ({ editor }) => setBody(editor.getMarkdown() + '\n'),
    onSelectionUpdate: () => redraw((n) => n + 1),
  })
  now.current = editor

  async function save() {
    if (!editor || busy || conflict || problem) return
    setBusy(true)
    setMessage('')
    editor.setEditable(false, false)
    try {
      const active = [...pending.current.values()].filter((p) => text.includes(p.name))
      if (active.reduce((s, p) => s + p.file.size, 0) > 33 * 1024 * 1024)
        throw new Error('这一批图片大于 33 MB，请分次保存。')
      const images = await Promise.all(active.map(encodeFile))
      const result = await request('save', { id: doc.id, rev: base.rev, text, images })
      done(result)
    } catch (e) {
      setMessage((e as Error).message)
      if (e instanceof RequestError && e.status === 409) {
        const next = await request().catch(() => null)
        const other = next?.docs.find((d) => d.id === doc.id)
        if (other && other.rev !== base.rev) {
          setConflict(other)
          setBody(text)
          setMode('markdown')
        }
      }
    } finally {
      if (!editor.isDestroyed) editor.setEditable(true, false)
      setBusy(false)
    }
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (!e.isComposing) void save()
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  })

  if (!editor) return null
  function switchMode(next: Mode) {
    if (!editor || next === mode) return
    const data = game ? readGame(text) : null
    const plain = data?.body ?? text
    if (next === 'visual' && specialSyntax(plain)) {
      setMessage('检测到扩展语法，为保留原文，请在 Markdown 模式编辑。')
      return
    }
    if (source && data) setFields(fieldsOf(data))
    if (next === 'visual') editor.commands.setContent(plain, { contentType: 'markdown', emitUpdate: false })
    setBody(next === 'markdown' ? text : plain)
    setLink(null)
    setMode(next)
    setMessage('')
  }
  const tools: [string, LucideIcon, () => unknown, boolean?][] = [
    ['撤销', Undo2, () => editor.chain().focus().undo().run()],
    ['重做', Redo2, () => editor.chain().focus().redo().run()],
    [
      '小节标题',
      Heading2,
      () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
      editor.isActive('heading', { level: 2 }),
    ],
    [
      '小标题',
      Heading3,
      () => editor.chain().focus().toggleHeading({ level: 3 }).run(),
      editor.isActive('heading', { level: 3 }),
    ],
    ['加粗', Bold, () => editor.chain().focus().toggleBold().run(), editor.isActive('bold')],
    ['斜体', Italic, () => editor.chain().focus().toggleItalic().run(), editor.isActive('italic')],
    [
      '引用',
      Quote,
      () => editor.chain().focus().toggleBlockquote().run(),
      editor.isActive('blockquote'),
    ],
    [
      '无序列表',
      List,
      () => editor.chain().focus().toggleBulletList().run(),
      editor.isActive('bulletList'),
    ],
    [
      '有序列表',
      ListOrdered,
      () => editor.chain().focus().toggleOrderedList().run(),
      editor.isActive('orderedList'),
    ],
    [
      '插入链接',
      Link2,
      () => setLink(link === null ? editor.getAttributes('link').href || '' : null),
      editor.isActive('link'),
    ],
    ['插入图片', ImagePlus, () => file.current?.click()],
  ]
  const image = editor.isActive('image')
  function applyLink(url: string, label?: string) {
    if (!editor) return
    if (!/^(https?:\/\/|(?:\.\.?\/)*[\p{L}\d_%.-])/iu.test(url) || /^(?!https?:)[^/]*:/i.test(url)) {
      setMessage('请输入完整的 HTTPS 地址或条目相对路径')
      return
    }
    const chain = editor.chain().focus()
    if (editor.state.selection.empty && !editor.isActive('link')) {
      chain
        .insertContent({
          type: 'text',
          text: label || url,
          marks: [{ type: 'link', attrs: { href: url } }],
        })
        .run()
    } else chain.extendMarkRange('link').setLink({ href: url }).run()
    setMessage('')
    setLink(null)
  }
  return (
    <section className={'writer' + (game ? ' game-writer' : '')}>
      <div className="edit-head">
        <div className="mode">
          {(['visual', 'markdown', 'profile'] as const).map((tab) => {
            if (!game && tab === 'profile') return null
            return (
              <button key={tab} className={mode === tab ? 'on' : ''} aria-pressed={mode === tab}
                disabled={busy || mode === tab || !!conflict || !!problem}
                onClick={() => switchMode(tab)}>
                {tab === 'visual' ? '可视化' : tab === 'markdown' ? 'Markdown' : '分类与评分'}
              </button>
            )
          })}
        </div>
        <div className="actions">
          <span className="status">{changed ? '未保存' : ''}</span>
          <button
            className="quiet"
            disabled={busy}
            onClick={() => {
              if (!changed || confirm('放弃这次未保存的修改？')) done()
            }}
          >
            取消
          </button>
          <button className="primary" disabled={busy || !!conflict || !!problem} onClick={save} title="Ctrl + S">
            <Check size={16} />
            {busy ? '保存中' : '保存'}
          </button>
        </div>
      </div>
      {mode === 'visual' && (
        <div className="tools">
          {tools.map(([name, Icon, act, active]) => (
            <button
              key={name}
              disabled={busy}
              className={active ? 'selected' : ''}
              title={name}
              aria-label={name}
              onMouseDown={(e) => e.preventDefault()}
              onClick={act}
            >
              <Icon size={17} />
            </button>
          ))}
          <input
            hidden
            type="file"
            multiple
            ref={file}
            aria-label="图片文件"
            accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
            onChange={(e) => {
              add(Array.from(e.target.files || []))
              e.target.value = ''
            }}
          />
        </div>
      )}
      {link !== null && mode === 'visual' && (
        <div className="inline">
          <select
            aria-label="选择条目"
            value=""
            onChange={(e) => {
              const target = docs.find((d) => d.id === e.target.value)
              if (target) applyLink(relative(doc.id, target.id), target.title)
            }}
          >
            <option value="">链接到条目…</option>
            {docs
              .filter((d) => d.id !== doc.id)
              .map((d) => (
                <option value={d.id} key={d.id}>
                  {d.title}
                </option>
              ))}
          </select>
          <input
            autoFocus
            value={link}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') applyLink(link)
              if (e.key === 'Escape') setLink(null)
            }}
            placeholder="或粘贴 https:// 链接"
          />
          <button className="outline" onClick={() => applyLink(link)}>
            插入
          </button>
          <button
            title="取消链接"
            onClick={() => {
              editor.chain().focus().extendMarkRange('link').unsetLink().run()
              setLink(null)
            }}
          >
            <Unlink2 size={16} />
          </button>
        </div>
      )}
      {image && mode === 'visual' && (
        <div className="inline">
          <span>图注</span>
          <input
            aria-label="图注"
            value={editor.getAttributes('image').alt || ''}
            onChange={(e) =>
              editor.commands.updateAttributes('image', { alt: e.target.value.replace(/[[\]\\]/g, '') })
            }
          />
          <button className="outline" onClick={() => editor.chain().focus().deleteSelection().run()}>
            <Trash2 size={15} />
            移出正文
          </button>
        </div>
      )}
      {(problem || message) && (
        <div role="alert" className="notice">
          {problem || message}
        </div>
      )}
      {conflict && (
        <div className="compare">
          <strong>磁盘上的新内容</strong>
          <pre>{conflict.text}</pre>
          <p>下方是你的草稿。把要保留的内容合到草稿里，确认后再保存。</p>
          <button
            className="outline"
            onClick={() => {
              setBase(conflict)
              setConflict(undefined)
              setMessage('')
            }}
          >
            已对照，继续编辑
          </button>
        </div>
      )}
      <div className="editor-area">
        {mode === 'profile' ? (
          <GameForm title={body.split('\n')[0].replace(/^# +/, '')} fields={fields}
            onChange={setFields} docs={docs} busy={busy} />
        ) : source ? (
          <textarea
            className="source"
            aria-label="Markdown 源文"
            value={text}
            onChange={(e) => setBody(e.target.value)}
            readOnly={busy}
            spellCheck={false}
          />
        ) : (
          <EditorContent editor={editor} />
        )}
        <div className="filename">{doc.id}</div>
      </div>
    </section>
  )
}
