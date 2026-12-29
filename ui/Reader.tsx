import { useState, useEffect, type MouseEvent } from 'react'
import {
  ArrowUpRight,
  ArrowRight,
  ListTree,
  Link2,
  Maximize2,
  Image as Photo,
  ArrowUp,
  BookOpen,
  Gamepad2,
  Lightbulb,
  PenLine,
} from 'lucide-react'
import { type Entry, type Picture, group, route } from './content'

export function Reader({
  entry,
  docs,
  zoom,
  edit,
}: {
  entry: Entry
  docs: Entry[]
  zoom: (pic: Picture) => void
  edit: () => void
}) {
  const { title, cover, sections, tags, html } = entry
  const [active, setActive] = useState(-1)
  const [bad, setBad] = useState(false)
  const backlinks = docs.filter((d) => d.id !== entry.id && d.links.includes(entry.id))
  useEffect(() => {
    const nodes = sections.map((_, i) => document.getElementById('section-' + i))
    const update = () => {
      let a = -1
      nodes.forEach((h, i) => {
        if (h && h.getBoundingClientRect().top < 140) a = i
      })
      if (
        window.scrollY > 25 &&
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2
      )
        a = nodes.length - 1
      setActive(a)
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [entry])
  const scroll = (n: number) =>
    document.getElementById('section-' + n)?.scrollIntoView({ behavior: 'smooth' })
  function interact(e: MouseEvent<HTMLElement>) {
    const t = e.target as HTMLElement
    if (t.dataset.index) zoom(entry.pictures[+t.dataset.index])
    const a = t.closest('a')
    if (a?.dataset.section) {
      e.preventDefault()
      scroll(+a.dataset.section)
    }
  }
  const MetaIcon = entry.kind === 'games' ? Gamepad2 : entry.kind === 'topics' ? Lightbulb : PenLine
  return (
    <div className={'reader ' + (!sections.length && !cover && !backlinks.length ? 'single' : '')}>
      <article>
        <div className="headline">
          <h1>{title}</h1>
          {tags.length > 0 && (
            <div className="meta">
              <MetaIcon size={16} />
              {tags.map((tag, i) => (
                <span key={i}>{tag}</span>
              ))}
            </div>
          )}
        </div>
        {cover && (
          <button className="small-img" onClick={() => zoom(cover)}>
            <img src={cover.src} alt={cover.alt} />
            <span>{cover.alt}</span>
          </button>
        )}
        {html.trim() ? (
          <div
            className="prose reading"
            onClick={interact}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && e.target instanceof HTMLImageElement) e.target.click()
            }}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        ) : (
          <div className="empty">
            <PenLine size={29} />
            <h3>还没有写下内容</h3>
            <p>
              {entry.kind === 'notes'
                ? '有些回忆暂时想不起出自哪款游戏，可以先记在这里。'
                : '从一张图、一句话，或一次难忘的选择开始。'}
            </p>
            <button className="outline" onClick={edit}>
              开始写
            </button>
          </div>
        )}
        <div className="end">
          <span>{entry.id}</span>
          <button onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
            <ArrowUp size={14} />
            回到顶部
          </button>
        </div>
      </article>
      <aside className="rail">
        {cover && (
          <figure>
            <button title="查看大图" onClick={() => zoom(cover)}>
              {bad ? (
                <span className="missing">
                  <Photo />
                  图片未找到
                </span>
              ) : (
                <img alt={cover.alt} src={cover.src} onError={() => setBad(true)} />
              )}
              <span className="expand">
                <Maximize2 size={14} />
              </span>
            </button>
            <figcaption>{cover.alt}</figcaption>
          </figure>
        )}
        <div className="rail-links">
          {!!sections.length && (
            <nav aria-label="本页目录">
              <h3>
                <ListTree size={16} />
                本页目录
              </h3>
              {sections.map((h, i) => (
                <button key={i} className={i === active ? 'current' : ''} onClick={() => scroll(i)}>
                  {h}
                </button>
              ))}
            </nav>
          )}
          {!!backlinks.length && (
            <div className="refs">
              <h3>
                <Link2 size={16} />
                链接到这里
              </h3>
              {backlinks.map((d) => (
                <a href={route(d.id)} key={d.id}>
                  {d.title}
                  <ArrowUpRight size={14} />
                </a>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  )
}

export function Collection({
  docs,
  kind,
  zoom,
  create,
}: {
  docs: Entry[]
  kind: string
  zoom: (p: Picture) => void
  create: () => void
}) {
  const images = docs.flatMap((d) => d.pictures)
  const gallery = kind === 'gallery'
  return (
    <div className="collection">
      <h1>{gallery ? '图片集' : kind === 'all' ? '全部条目' : group[kind as keyof typeof group]}</h1>
      {gallery ? (
        <div className="album">
          {images.length === 0 && <p>在条目中插入的图片会出现在这里。</p>}
          {images.map((pic, i) => (
            <figure key={i}>
              <button onClick={() => zoom(pic)}>
                <img src={pic.src} alt={pic.alt} />
              </button>
              <figcaption>
                <a href={route(pic.id)}>{docs.find((d) => d.id === pic.id)?.title}</a>
                <span>{pic.alt}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      ) : (
        Object.entries(group)
          .filter(([k]) => k === kind || kind === 'all')
          .map(([k, name]) => (
            <section key={k}>
              {kind === 'all' && <h2>{name}</h2>}
              {docs
                .filter((d) => d.kind === k)
                .map((d) => (
                  <a className="index-item" key={d.id} href={route(d.id)}>
                    {d.cover ? (
                      <img src={d.cover.src} alt="" />
                    ) : (
                      <span className="initial">
                        <BookOpen size={24} />
                      </span>
                    )}
                    <div>
                      <strong>{d.title}</strong>
                      <p>{d.tags.join(' · ') || d.plain.trim().slice(0, 70) || '暂时空白'}</p>
                    </div>
                    <ArrowRight size={18} />
                  </a>
                ))}
              {!docs.some((d) => d.kind === k) && (
                <button className="outline" onClick={create}>
                  新建条目
                </button>
              )}
            </section>
          ))
      )}
    </div>
  )
}
