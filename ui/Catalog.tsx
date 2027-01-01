import { useState } from 'react'
import { ArrowUpRight, BookOpen, ChevronRight, Lightbulb, Search, Star, X } from 'lucide-react'
import { categories, dimensions, dimensionNames, unfiled } from '../game.mjs'
import { route, type Entry } from './content'

export const categoryOf = (doc: Entry) => doc.profile.category || unfiled
const categoryNames = [...categories, unfiled]
export function catalogRoute(key: string, value: string, page = 'games') {
  return page + '?' + new URLSearchParams({ [key]: value })
}

export function CategoryTree({ games, active, current, open, page }: {
  games: Entry[]
  active?: string
  current?: Entry
  open: (id: string) => void
  page: string
}) {
  const [expanded, setExpanded] = useState<string[]>([])
  return categoryNames.map((category) => {
    const rows = games.filter((d) => categoryOf(d) === category)
    if (!rows.length) return null
    const show = expanded.includes(category)
    const selected = current?.kind === 'games' ? categoryOf(current) === category : active === category
    return (
      <div key={category}>
        <div className={'category-row' + (selected ? ' chosen' : '')}>
          <button aria-label={(show ? '收起' : '展开') + category} aria-expanded={show}
            onClick={() => setExpanded(show ? expanded.filter((c) => c !== category) : [...expanded, category])}>
            <ChevronRight size={14} />
          </button>
          <button onClick={() => open(catalogRoute('category', category, page))}>
            {category}<span>{rows.length}</span>
          </button>
        </div>
        {show && rows.map((item) => (
          <button className={'leaf sub-game' + (item.id === current?.id ? ' chosen' : '')}
            title={item.title} key={item.id} onClick={() => open(item.id)}><span>{item.title}</span></button>
        ))}
      </div>
    )
  })
}

type Props = {
  docs: Entry[]
  page: string
  filters: URLSearchParams
  update: (page: string, replace?: boolean) => void
  rate: (entry: Entry) => void
}

// 筛选条件放在地址中，从文章返回或刷新时仍能回到同一组游戏。
export function Catalog({ docs, page, filters, update, rate }: Props) {
  const reference = page === 'reference'
  const games = docs.filter((d) => d.kind === 'games')
  const category = filters.get('category') || ''
  const tag = filters.get('tag') || ''
  const status = filters.get('status') || ''
  const sort = filters.get('sort') || (reference ? '开发启发' : 'title')
  const term = filters.get('q') || ''
  const needle = term.trim().toLocaleLowerCase()
  const annotated = filters.has('insights')
  const countTags = new Map<string, number>()
  for (const d of games) {
    if (category && categoryOf(d) !== category) continue
    for (const item of d.profile.gameplay) countTags.set(item, (countTags.get(item) || 0) + 1)
  }
  if (tag && !countTags.has(tag)) countTags.set(tag, 0)
  const tags = [...countTags.entries()].sort(([a, x], [b, y]) => y - x || a.localeCompare(b, 'zh-CN'))
  const byScore = dimensionNames.includes(sort)
  const value = (d: Entry) => byScore ? d.profile.scores[sort] ?? null : d.rating.mean
  const results = games.filter((d) => {
    if (category && categoryOf(d) !== category) return false
    if (tag && !d.profile.gameplay.includes(tag)) return false
    if (annotated && !d.insights.length) return false
    if (status === 'empty' && d.rating.count) return false
    if (status === 'rated' && !d.rating.count) return false
    if (status === 'partial' && (!d.rating.count || d.rating.count === dimensions.length)) return false
    if (status === 'complete' && d.rating.count !== dimensions.length) return false
    return !needle || d.text.toLocaleLowerCase().includes(needle)
  })
  if (byScore || sort === 'mean') {
    results.sort((a, b) => (value(b) ?? -1) - (value(a) ?? -1) ||
      (reference ? Number(!!b.insights.length) - Number(!!a.insights.length) : 0))
  }
  function change(key: string, value: string) {
    const params = new URLSearchParams(filters)
    if (value) params.set(key, value)
    else params.delete(key)
    if (key === 'category') params.delete('tag')
    update(page + (params.size ? '?' + params : ''), key === 'q')
  }
  const subtitle = reference ? '开发参考' : '游戏目录'
  const topics = docs.filter((d) => d.kind === 'topics')
  return (
    <div className="collection catalog">
      <div className="catalog-title">
        <h1>{subtitle}</h1><span>{results.length === games.length ? games.length : results.length + ' / ' + games.length} 款</span>
      </div>
      {reference && (
        <div className="topic-strip">
          <Lightbulb size={17} /> 按玩法对照设计，打开游戏可记下观察和实验。
          {topics.map((topic) => <a href={route(topic.id)} key={topic.id}>{topic.title}<ArrowUpRight size={13} /></a>)}
        </div>
      )}
      <div className="catalog-tools">
        <label className="catalog-search">
          <Search size={16} />
          <input type="search" aria-label="筛选游戏" placeholder="游戏名、玩法或正文" value={term}
            onChange={(e) => change('q', e.target.value)} />
        </label>
        <select aria-label="筛选分类" value={category} onChange={(e) => change('category', e.target.value)}>
          <option value="">全部分类</option>
          {categoryNames.map((name) => {
            const count = games.filter((d) => categoryOf(d) === name).length
            return count || name === category ? <option key={name} value={name}>{name}（{count}）</option> : null
          })}
        </select>
        <select aria-label="筛选玩法标签" value={tag} onChange={(e) => change('tag', e.target.value)}>
          <option value="">全部玩法</option>
          {tags.map(([name, count]) => <option value={name} key={name}>{name}（{count}）</option>)}
        </select>
        <select aria-label="评分状态" value={status} onChange={(e) => change('status', e.target.value)}>
          <option value="">全部评分</option>
          <option value="empty">未评分</option>
          <option value="rated">已评分</option>
          <option value="partial">部分已评</option>
          <option value="complete">全部已评</option>
        </select>
        <select aria-label="排序方式" value={sort} onChange={(e) => change('sort', e.target.value)}>
          <option value="title">按名称</option>
          <option value="mean">综合分 ↓</option>
          {dimensionNames.map((name) => <option value={name} key={name}>{name} ↓</option>)}
        </select>
      </div>
      <div className="catalog-caption">
        <label><input type="checkbox" checked={annotated}
          onChange={(e) => change('insights', e.target.checked ? '1' : '')} /> 只看有开发笔记的游戏</label>
        {!!filters.size && <button onClick={() => update(page)}><X size={14} />重置筛选</button>}
        <span>{byScore ? sort : '综合分'}</span>
      </div>
      {results.map((entry) => {
        const score = value(entry)
        const excerpt = entry.insights.find((line) => line.toLocaleLowerCase().includes(needle)) || entry.insights[0]
        return (
          <div className="game-row" key={entry.id}>
            <a className="thumb" href={route(entry.id)} tabIndex={-1} aria-hidden="true">
              {entry.cover ? <img loading="lazy" src={entry.cover.src} alt="" /> : <BookOpen size={20} />}
            </a>
            <div className="game-summary">
              <a className="game-name" href={route(entry.id)}>{entry.title}</a>
              <div className="game-links">
                <button className="category-link" onClick={() => change('category', categoryOf(entry))}>
                  {categoryOf(entry)}
                </button>
                {entry.profile.gameplay.map((name) => (
                  <button key={name} aria-pressed={tag === name}
                    onClick={() => change('tag', tag === name ? '' : name)}>{name}</button>
                ))}
              </div>
              {reference && !!(excerpt || entry.plain.trim()) && (
                <a className="excerpt" href={route(entry.id)}>
                  <b>{excerpt ? '笔记' : '简介'}</b>{excerpt || entry.plain.trim()}
                </a>
              )}
            </div>
            <button className="row-rating" aria-label={'为' + entry.title + '评分'} onClick={() => rate(entry)}>
              <span><Star size={15} />{score === null ? '未评' : byScore ? score : score.toFixed(1)}</span>
              {!byScore && !!entry.rating.count && <small>已评 {entry.rating.count}/{dimensions.length}</small>}
            </button>
          </div>
        )
      })}
      {!results.length && <div className="empty">
        {games.length ? '没有匹配的游戏' : '还没有游戏条目'}
        {!!filters.size && <button className="outline" onClick={() => update(page)}>查看所有游戏</button>}
      </div>}
    </div>
  )
}
