import { useState } from 'react'
import { Check, ChevronDown, Plus, Star, X } from 'lucide-react'
import { categories, dimensions, parseTags, summarize, unfiled } from '../game.mjs'
import type { Entry } from './content'

export type GameFields = { category: string; tags: string; scores: Record<string, number> }
export function fieldsOf(info: Entry['profile']): GameFields {
  return { category: info.category, tags: info.gameplay.join('、'), scores: info.scores }
}

export function GameForm({ title, fields, onChange, docs, busy }: {
  title: string
  fields: GameFields
  onChange: (form: GameFields) => void
  docs: Entry[]
  busy: boolean
}) {
  const [expand, setExpand] = useState(false)
  const { category, scores, tags } = fields
  const { count, mean } = summarize(scores)
  const selected = parseTags(tags)
  const suggestions = new Map<string, number>()
  for (const doc of docs) {
    for (const tag of doc.profile.gameplay) {
      if (!selected.includes(tag)) {
        const weight = category && doc.profile.category === category ? 10 : 1
        suggestions.set(tag, (suggestions.get(tag) || 0) + weight)
      }
    }
  }
  const ranked = [...suggestions.keys()].sort((a, b) => suggestions.get(b)! - suggestions.get(a)!)
  function setScore(name: string, value: string) {
    const next = { ...scores }
    if (value === '') delete next[name]
    else next[name] = Number(value)
    onChange({ ...fields, scores: next })
  }
  function setTags(items: string[]) {
    onChange({ ...fields, tags: items.join('、') })
  }
  return (
    <fieldset className="game-form" disabled={busy}>
      <h1>{title}</h1>
      <section className="rating-editor">
        <div className="section-line">
          <h2>我的评分</h2>
          <output className="average" aria-label="综合分" aria-live="polite">
            <Star size={16} /> 综合分 <b>{mean === null ? '未评分' : mean.toFixed(1)}</b>
            <span>已评 {count}/{dimensions.length}</span>
          </output>
        </div>
        <p>每项 1–10 分。综合分只取已评项的平均值，选「未评」可撤销该项。</p>
        {dimensions.map(([name, prompt]) => (
          <label className="score-row" key={name}>
            <span><strong>{name}</strong><small>{prompt}</small></span>
            <select aria-label={name} value={scores[name] ?? ''}
              onChange={(e) => setScore(name, e.target.value)}>
              <option value="">未评</option>
              {Array.from({ length: 10 }, (_, i) => (
                <option key={i} value={i + 1}>{i + 1} 分</option>
              ))}
            </select>
          </label>
        ))}
      </section>
      <section className="tag-editor">
        <label htmlFor="category">主分类</label>
        <select id="category" value={category}
          onChange={(e) => onChange({ ...fields, category: e.target.value })}>
          <option value="">{unfiled}</option>
          {categories.map((name) => <option key={name}>{name}</option>)}
        </select>
        <label htmlFor="gameplay">玩法标签</label>
        <p>用顿号或逗号分隔，也可以从已有标签中选取。</p>
        <input className="field" id="gameplay" value={tags} placeholder="例如 战棋、地形战术"
          onChange={(e) => onChange({ ...fields, tags: e.target.value })} />
        <div className="tag-options">
          {selected.map((tag) => (
            <button key={tag} className="tag selected" aria-label={'移除标签 ' + tag}
              onClick={() => setTags(selected.filter((t) => t !== tag))}>
              <Check size={13} />{tag}<X size={12} />
            </button>
          ))}
        </div>
        {ranked.length > 0 && (
          <>
            <div className="tag-options suggestions">
              {ranked.slice(0, expand ? undefined : 10).map((tag) => (
                <button className="tag" key={tag} onClick={() => setTags([...selected, tag])}>
                  <Plus size={13} />{tag}
                </button>
              ))}
            </div>
            {ranked.length > 10 && (
              <button className="more-tags" aria-expanded={expand} onClick={() => setExpand(!expand)}>
                {expand ? '收起标签' : '查看全部已有标签'}<ChevronDown size={15} />
              </button>
            )}
          </>
        )}
      </section>
    </fieldset>
  )
}
