// @ts-check
// 网页和 GitHub 目录共用同一份 Markdown 约定。游戏名与实际归类只写在各自的文章里。
export const categories = [
  '生活与养成', '经营与建设', '开放探索', '角色与旅程', '动作与闯关',
  '战略与防守', '小队与战术', '局内构筑', '叙事与解谜',
]
export const unfiled = '未分类'
export const dimensions = [
  ['核心玩法', '反复做的那件事本身有多吸引人？'],
  ['交互反馈', '操作是否顺手，能否看懂选择带来的后果？'],
  ['节奏设计', '挑战、休息与进展的安排是否合适？'],
  ['视听氛围', '画面、声音和演出是否让人投入？'],
  ['个人共鸣', '这段体验对当时或现在的你有多重要？'],
  ['开发启发', '有多少值得借鉴或警惕的设计？'],
]
export const dimensionNames = dimensions.map(([name]) => name)

/** @typedef {{category: string, gameplay: string[], scores: Record<string, number>}} Profile */

/** @param {string} tags */
export function parseTags(tags) {
  return [...new Set(tags.split(/[、，,；;\n]/).map((s) => s.trim()).filter(Boolean))]
}

/** @param {string} tag */
export const validTag = (tag) =>
  tag.length <= 30 && /^[\p{L}\p{N} +\-:：/（）()&·]+$/u.test(tag)

/** 只认已知维度的有效分项。未评时返回 null，以免排序或显示时被当成零分。
 * @param {Record<string,number>} scores */
export function summarize(scores) {
  const values = dimensionNames.map((name) => scores[name]).filter(validScore)
  return {
    count: values.length,
    mean: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null,
  }
}

/** @param {number} n */
function validScore(n) {
  return Number.isInteger(n) && n >= 1 && n <= 10
}

// 标题下原有的英文名、时期等斜体信息仍属于正文。只取紧随其后的专用段落。
/** @param {string} text */
function lead(text) {
  return text.match(/^\uFEFF?# +[^\n]+(?:\n{1,2}|$)(?:\*[^*\n]+\*[ \t]*(?:\n{1,2}|$))?/)?.[0] || ''
}

/** @param {string} text */
export function readGame(text) {
  const prefix = lead(text)
  let rest = text.slice(prefix.length)
  /** @type {Profile} */
  const data = { category: '', gameplay: [], scores: {} }
  const fail = (/** @type {string} */ issue) => ({ ...data, scores: /** @type {Record<string,number>} */ ({}), issue, body: text })
  if (prefix && rest.startsWith('**分类**')) {
    const row = rest.match(/^\*\*分类\*\* +([^\n·]+?)(?: *· *\*\*玩法标签\*\* +([^\n]+))? *(?:\n{1,2}|$)/)
    if (!row) return fail('分类行格式有误，请检查分类和玩法标签。')
    const name = row[1].trim()
    if (name !== unfiled && !categories.includes(name)) return fail('请使用游戏目录中的主分类。')
    data.category = name === unfiled ? '' : name
    data.gameplay = parseTags(row[2] || '')
    if (!data.gameplay.every(validTag)) return fail('玩法标签请用顿号分隔，每个不超过 30 个字，勿使用 Markdown 标记。')
    rest = rest.slice(row[0].length)
  }
  if (prefix && rest.startsWith('**分项评分**')) {
    const row = rest.match(/^\*\*分项评分\*\* +([^\n]+)(?:\n{1,2}|$)/)
    if (!row) return fail('分项评分为空，未打分时可以移除整行。')
    for (const pair of row[1].split('·')) {
      const [name, value, extra] = pair.trim().split(/\s+/)
      if (!dimensionNames.includes(name) || extra || Object.hasOwn(data.scores, name) ||
        !/^\d+$/.test(value) || !validScore(Number(value))) {
        return fail('每项只能填写一次 1–10 的整数，综合分由分项自动计算。')
      }
      data.scores[name] = Number(value)
    }
    rest = rest.slice(row[0].length)
  }
  if (prefix && /^\*\*(分类|分项评分|综合分)\*\*/.test(rest)) {
    return fail('请检查重复或顺序错误的分类、评分行。综合分无需填写。')
  }
  return { ...data, issue: '', body: prefix + rest }
}

/** 只替换标题附近的字段。未填写的字段不生成占位文字，综合分永远不回写到条目。
 * @param {string} body 去掉分类、评分行的原文
 * @param {Profile} data */
export function writeGame(body, { category, gameplay, scores }) {
  const rows = []
  if (category || gameplay.length) {
    rows.push('**分类** ' + (category || unfiled) +
      (gameplay.length ? ' · **玩法标签** ' + gameplay.join('、') : ''))
  }
  const items = dimensionNames.filter((name) => validScore(scores[name]))
  if (items.length) rows.push('**分项评分** ' + items.map((name) => name + ' ' + scores[name]).join(' · '))
  if (!rows.length) return body
  const prefix = lead(body)
  if (!prefix) throw new Error('请在第一行保留 # 游戏名。')
  const rest = body.slice(prefix.length)
  return prefix.replace(/\n+$/, '') + '\n\n' + rows.join('\n\n') + (rest ? '\n\n' + rest : '\n')
}
