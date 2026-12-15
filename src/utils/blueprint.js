import { outlineChapters } from './creator.js'
import { isFormattedDocument } from './document.js'
import { chapterTail, ledgerPromptBlockByCast } from './creatorAi.js'

/**
 * v3 作品资料（AI Story Blueprint）纯函数层。
 *
 * 后端目前没有 Blueprint 的结构化存储与 /ai/blueprint/* 接口，这里承担三件事：
 * 1. Blueprint 与既有 ledger 十类自由文本的双向序列化，保证旧作品能读、新作品能落库；
 * 2. 把 AI 返回的任意文本（完整设定段 / 单段补充 / 非结构化散文）宽松解析成四张资料卡；
 * 3. 生成提示词与章级元数据的纯函数拼装，供页面与 node:test 复用。
 * 所有函数都不访问 DOM 与网络，解析失败一律降级而不是抛错。
 */

const str = value => typeof value === 'string' ? value : value == null ? '' : String(value)
const lines = value => str(value).replace(/\r\n?/g, '\n').split('\n')
const compact = value => lines(value).map(line => line.trim()).filter(Boolean)

/** 清理自由文本：统一换行、去掉首尾空白，不折叠正文内部空行。 */
const cleanText = value => str(value).replace(/\r\n?/g, '\n').trim()

/** 稳定的人物/物品 key：同名永远得到同一个 key，刷新与重新解析都不会漂移。 */
export function nameKey(prefix, name) {
  const text = str(name).trim()
  let hash = 0
  for (const char of text) hash = (hash * 31 + char.codePointAt(0)) % 0x7fffffff
  return `${prefix}-${hash.toString(36)}`
}

const PALETTE = ['#244e6b', '#52758d', '#485e70', '#7f9cb0', '#93473a', '#5c6b78']

export const emptyBlueprint = () => ({
  status: 'draft',
  storyCore: { logline: '', summary: '', coreConflict: '', narrativeStyle: '', contentBoundary: '', endingTone: '' },
  world: { setting: '', rules: [], constraints: [] },
  outline: { mainline: '', acts: [], endingHanger: '' },
  characters: [],
  items: [],
  relations: [],
  planEpisodes: 12,
  minutesPerEpisode: 2,
  updatedAt: ''
})

const textField = value => cleanText(value)
// 摘要/风格这类「整段」字段：遇到下一个小节标题就截断，避免把下一节内容并进来。
const SECTION_BOUNDARY = /^[\s#>*【\[『「]*(?:故事简介|主要人物|人物关系|人物增补|重要道具档案|道具档案|写法基线|世界观|世界规则|故事主线|结尾悬念|第一幕|第二幕|第三幕|章节标题|章节概要|本章出场|本章物品|本章关系|一句话梗概|核心冲突|叙事风格|内容边界)[】\]』」*]*\s*[：:]?/
const listField = value => (Array.isArray(value) ? value.filter(Boolean) : [])

/** 宽松归一：后端/旧数据缺字段一律补空，非法条目丢弃，key 去重。 */
export function normalizeBlueprint(raw) {
  const base = emptyBlueprint()
  const source = raw && typeof raw === 'object' ? raw : {}
  const core = source.storyCore && typeof source.storyCore === 'object' ? source.storyCore : {}
  const world = source.world && typeof source.world === 'object' ? source.world : {}
  const outline = source.outline && typeof source.outline === 'object' ? source.outline : {}
  const seenCharacter = new Set()
  const characters = listField(source.characters).map((item, index) => {
    const entry = item && typeof item === 'object' ? item : {}
    const name = cleanText(entry.name) || `人物${index + 1}`
    let key = cleanText(entry.key) || nameKey('c', name)
    while (seenCharacter.has(key)) key += 'x'
    seenCharacter.add(key)
    return {
      key,
      name,
      role: cleanText(entry.role),
      age: cleanText(entry.age),
      gender: cleanText(entry.gender),
      goal: cleanText(entry.goal),
      trait: cleanText(entry.trait),
      secret: cleanText(entry.secret),
      growth: cleanText(entry.growth),
      appearance: cleanText(entry.appearance),
      portraitUrl: cleanText(entry.portraitUrl),
      threeViewUrls: entry.threeViewUrls && typeof entry.threeViewUrls === 'object' ? entry.threeViewUrls : {},
      color: cleanText(entry.color) || PALETTE[index % PALETTE.length]
    }
  })
  const seenItem = new Set()
  const items = listField(source.items).map((item, index) => {
    const entry = item && typeof item === 'object' ? item : {}
    const name = cleanText(entry.name) || `物品${index + 1}`
    let key = cleanText(entry.key) || nameKey('i', name)
    while (seenItem.has(key)) key += 'x'
    seenItem.add(key)
    const track = listField(entry.track).map(point => ({
      chapterNo: Number(point?.chapterNo) || 0,
      event: cleanText(point?.event)
    })).filter(point => point.event)
    return {
      key,
      name,
      icon: cleanText(entry.icon),
      desc: cleanText(entry.desc),
      owner: cleanText(entry.owner),
      count: cleanText(entry.count),
      state: cleanText(entry.state),
      imageUrl: cleanText(entry.imageUrl),
      threeViewUrls: entry.threeViewUrls && typeof entry.threeViewUrls === 'object' ? entry.threeViewUrls : {},
      track
    }
  })
  const characterKeys = new Set(characters.map(character => character.key))
  const seenRelation = new Set()
  const relations = listField(source.relations).map((item, index) => {
    const entry = item && typeof item === 'object' ? item : {}
    return {
      a: cleanText(entry.a),
      b: cleanText(entry.b),
      label: cleanText(entry.label),
      dash: entry.dash === true,
      color: cleanText(entry.color) || PALETTE[index % PALETTE.length]
    }
  }).filter(relation => relation.a && relation.b && relation.a !== relation.b && characterKeys.has(relation.a) && characterKeys.has(relation.b))
    .filter(relation => {
      const id = [relation.a, relation.b].sort().join('|')
      if (seenRelation.has(id)) return false
      seenRelation.add(id)
      return true
    })
  return {
    ...base,
    status: source.status === 'confirmed' ? 'confirmed' : 'draft',
    storyCore: {
      logline: textField(core.logline),
      summary: textField(core.summary),
      coreConflict: textField(core.coreConflict),
      narrativeStyle: textField(core.narrativeStyle),
      contentBoundary: textField(core.contentBoundary),
      endingTone: textField(core.endingTone)
    },
    world: {
      setting: textField(world.setting),
      rules: listField(world.rules).map(rule => ({
        name: cleanText(rule?.name),
        detail: cleanText(rule?.detail)
      })).filter(rule => rule.name || rule.detail),
      constraints: listField(world.constraints).map(cleanText).filter(Boolean)
    },
    outline: {
      mainline: textField(outline.mainline),
      acts: listField(outline.acts).map((act, index) => ({
        name: cleanText(act?.name) || `第${index + 1}幕`,
        range: cleanText(act?.range),
        summary: cleanText(act?.summary),
        beats: listField(act?.beats).map(cleanText).filter(Boolean)
      })).filter(act => act.summary || act.beats.length),
      endingHanger: textField(outline.endingHanger)
    },
    characters,
    items,
    relations,
    planEpisodes: Math.min(60, Math.max(1, Number(source.planEpisodes) || base.planEpisodes)),
    minutesPerEpisode: [1, 1.5, 2].includes(Number(source.minutesPerEpisode)) ? Number(source.minutesPerEpisode) : 2,
    updatedAt: cleanText(source.updatedAt)
  }
}

/** 取第一句（中英文句末标点或换行），用于把一段灵感收成一句话梗。 */
export function firstSentence(value) {
  const text = cleanText(value).replace(/\n+/g, ' ')
  if (!text) return ''
  const match = text.match(/^.*?[。！？!?；;]/)
  const sentence = (match ? match[0] : text).trim()
  return sentence.slice(0, 120)
}

const LABELS = {
  logline: ['一句话梗概', '一句话简介', 'logline', '一句话故事'],
  summary: ['故事简介', '剧情简介', '简介', '故事梗概'],
  coreConflict: ['核心冲突'],
  narrativeStyle: ['叙事风格', '写作风格', '风格'],
  contentBoundary: ['内容边界', '创作边界', '内容限制'],
  endingTone: ['结局基调', '结局'],
  mainline: ['故事主线', '主线'],
  endingHanger: ['结尾悬念', '结尾钩子'],
  setting: ['世界观', '世界设定', '背景设定'],
  worldRules: ['规则', '世界规则'],
  styleGuide: ['写法基线']
}

/** 读取「标签：内容」形式的行；标签支持 Markdown 前缀与书名号。 */
export function labelledValue(text, keys) {
  const wanted = (Array.isArray(keys) ? keys : [keys]).map(key => key.toLowerCase())
  const matcher = new RegExp('^[\\s#>*【\\[『「]*(' + wanted.map(escapeRegExp).join('|') + ')[】\\]』」*]*\\s*[：:]?\\s*(.*)$', 'i')
  const rows = lines(text)
  for (let index = 0; index < rows.length; index += 1) {
    const match = rows[index].trim().match(matcher)
    if (!match) continue
    const inline = cleanText(match[2])
    if (inline) return inline
    // 后端五段格式常把标签单独占一行，内容在下一行。
    const next = rows.slice(index + 1).map(line => line.trim()).find(Boolean)
    return next && !SECTION_BOUNDARY.test(next) ? cleanText(next) : ''
  }
  return ''
}

function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * 解析「姓名（年龄/性别）：身份｜外貌｜性格｜动机与软肋｜成长线｜藏着的事」人物卡。
 * 兼容「姓名：描述」单段写法和逐行续写；解析不到的行不会吞掉上一人。
 */
function splitCharacterFields(text) {
  // 前六格位置固定（身份/外貌/性格/动机/成长/秘密），空槽必须保留，否则往返后字段会错位。
  return String(text).split(/[｜|]/).map(part => part.trim())
}

export function parseCharacterBlocks(value) {
  const characters = []
  const re = /^[\s#>*·•-]*([一-龥A-Za-z][一-龥A-Za-z0-9·]{0,11})\s*(?:[（(]([^）)]{0,40})[）)])?\s*[：:]\s*(.*)$/
  const skip = /^(主要人物|人物|角色|人物关系|人物便签|人物增补|新增人物|故事简介|人物卡|本章出场|本章人物|重要道具档案|写法基线|世界观|故事主线|结尾悬念)$/
  for (const raw of lines(value)) {
    const line = raw.trim()
    if (!line) continue
    const match = line.match(re)
    if (match && !skip.test(match[1])) {
      const [age, gender] = cleanText(match[2]).split(/[/／、,，]/).map(part => part.trim())
      const cells = cleanText(match[3]) ? splitCharacterFields(match[3]) : []
      characters.push({
        name: match[1],
        age: age || '',
        gender: gender || '',
        fields: cells
      })
      continue
    }
    // 段标题（『人物关系』/【重要道具档案】等）是边界，不能并进上一个人物的成长线。
    if (/^[【\[『「#>*]+[^】\]』」]{1,16}[】\]』」*]*$/.test(line)) continue
    if (!characters.length) continue
    // 续行并入最后一人：优先补成长线，其次动机，避免把新段落误当新人物。
    const last = characters[characters.length - 1]
    if (last.fields.length && last.fields.length < 5) last.fields[last.fields.length - 1] += line
    else last.fields.push(line)
  }
  return characters.map((character, index) => ({
    key: nameKey('c', character.name),
    name: character.name,
    age: character.age,
    gender: character.gender,
    role: character.fields[0] || '',
    appearance: character.fields[1] || '',
    trait: character.fields[2] || '',
    goal: character.fields[3] || '',
    growth: character.fields[4] || '',
    secret: character.fields[5] || '',
    color: PALETTE[index % PALETTE.length]
  }))
}

const ICON_HINTS = [
  { icon: 'tape', re: /磁带|录音带|卡带|tape/i },
  { icon: 'radio', re: /收音机|电台|radio|频段|频率/i },
  { icon: 'note', re: /留言|信纸|纸页|笔记|note|信/i },
  { icon: 'key', re: /钥匙|key/i },
  { icon: 'mask', re: /面具|傩|mask/i }
]

function guessIcon(...parts) {
  const text = parts.map(str).join(' ')
  return ICON_HINTS.find(hint => hint.re.test(text))?.icon || 'generic'
}

/** 解析道具档案：名称｜件数持有人｜当前状态｜外观。缺列不补假值。 */
export function parsePropsText(value) {
  return compact(value).map((line, index) => {
    const cells = line.split(/[｜|]/).map(cell => cell.trim())
    const name = cells[0] || ''
    return {
      key: nameKey('i', name || `道具${index + 1}`),
      name,
      count: cells[1] || '',
      owner: cells[2] || '',
      state: cells[3] || '',
      desc: cells[4] || '',
      icon: guessIcon(name, cells[4]),
      track: []
    }
  }).filter(item => item.name)
}

/**
 * 生成图是用户资产：台账文本里没有，AI 整理返回的也只有文本字段。
 * 用台账重解析结果或整理结果替换资料前调用，按 key 与名称（含改名后的新名称）
 * 把旧条目的三视图 / 证件照 / 物品图带回，否则整段替换等于把图片全部抹掉。
 * renamed 传本次被编辑的条目 { name, entry }，让改名后仍能对上原图。
 */
export function keepAssetFields(next, previous, renamed) {
  const byKey = new Map()
  const byName = new Map()
  const remember = item => {
    if (!item) return
    if (item.key && !byKey.has(item.key)) byKey.set(item.key, item)
    const name = cleanText(item.name)
    if (name && !byName.has(name)) byName.set(name, item)
  }
  for (const item of previous || []) remember(item)
  if (renamed?.entry) remember({ ...renamed.entry, name: renamed.name })
  return (Array.isArray(next) ? next : []).map(item => {
    const hit = byKey.get(item.key) || byName.get(cleanText(item.name))
    if (!hit) return item
    const merged = { ...item }
    const views = { ...(hit.threeViewUrls || {}), ...(merged.threeViewUrls || {}) }
    if (Object.keys(views).length) merged.threeViewUrls = views
    for (const field of ['portraitUrl', 'imageUrl']) {
      if (!cleanText(merged[field]) && cleanText(hit[field])) merged[field] = hit[field]
    }
    return merged
  })
}

/**
 * 台账单元格：换行与竖线都会被解析层当分隔符，写回前一律抹平成空格。
 */
export const ledgerCell = value => String(value ?? '').replace(/[\r\n]/g, ' ').split('|').join(' ').split('｜').join(' ').trim()

/**
 * 人物档案 → 台账行：`名称（年龄/性别）：身份｜外貌｜性格｜目标｜成长｜藏着的事`。
 * 生图提示词改为每次生成时现场填写，不再进台账文本。
 */
export function characterLedgerLine(entry = {}) {
  const cell = ledgerCell
  const bracket = [entry.age, entry.gender].filter(Boolean).join('/')
  const cells = [entry.role, entry.appearance, entry.trait, entry.goal, entry.growth, entry.secret].map(cell)
  return cell(entry.name) + (bracket ? '（' + bracket + '）' : '') + '：' + cells.join('｜')
}

/** 物品档案 → 台账行：`名称｜数量｜归属｜状态｜描述`。 */
export function itemLedgerLine(entry = {}) {
  const cell = ledgerCell
  return [entry.name, entry.count, entry.owner, entry.state, entry.desc].map(cell).join('｜')
}

/** 解析关系行：A ↔ B：关系性质 + 张力 + 藏着的事。返回名称对，由调用方换成 key。 */
export function parseRelationLines(value) {
  const rows = []
  for (const line of compact(value)) {
    const match = line.match(/^(.{1,24}?)\s*(?:↔|<->|⇄|—|－|--|-|至|与|和)\s*(.{1,24}?)\s*[：:]\s*(.+)$/)
    if (!match) continue
    const [, left, right, label] = match
    const clean = text => text.replace(/^[\s#*【\[『「]+|[】\]』」*\s]+$/g, '').trim()
    rows.push({ aName: clean(left), bName: clean(right), label: cleanText(label) })
  }
  return rows
}

function resolveCharacter(name, characters) {
  const wanted = cleanText(name)
  if (!wanted) return null
  const exact = characters.find(character => character.name === wanted)
  if (exact) return exact
  return characters.find(character => wanted.includes(character.name) || character.name.includes(wanted)) || null
}

/** 关系行 → 结构化 edges；两边都必须能落到人物卡上，否则丢弃。 */
function relationsFromLines(value, characters) {
  const edges = []
  for (const row of parseRelationLines(value)) {
    const a = resolveCharacter(row.aName, characters)
    const b = resolveCharacter(row.bName, characters)
    if (!a || !b || a.key === b.key) continue
    edges.push({
      a: a.key,
      b: b.key,
      label: row.label || '关系待补充',
      dash: /隐瞒|质疑|怀疑|暗|未公开|推断|疏远/.test(row.label),
      color: PALETTE[edges.length % PALETTE.length]
    })
  }
  return edges
}

/** 解析作品大纲：故事主线 / 三幕结构 / 结尾悬念；不含章节级事件卡。 */
export function parseOutlineText(value) {
  const text = cleanText(value)
  const mainline = labelledValue(text, LABELS.mainline)
  const endingHanger = labelledValue(text, LABELS.endingHanger)
  const acts = []
  const actRe = /^[#>*\s]*第\s*([一二三四五六七八九十])\s*幕\s*(?:[（(]([^）)]*)[）)])?\s*[·：:\-—]?\s*(.*)$/
  for (const raw of lines(text)) {
    const line = raw.trim()
    const match = line.match(actRe)
    if (!match) continue
    const name = `第${match[1]}幕`
    let range = cleanText(match[2])
    let summary = cleanText(match[3])
    // 兼容「第一幕 · 1–4 集：发现留言」：幕名与集数之间用中点/冒号分隔。
    if (!range && /[:：]/.test(summary)) {
      const [head, ...rest] = summary.split(/[:：]/)
      range = cleanText(head)
      summary = cleanText(rest.join('：'))
    }
    if (summary) acts.push({ name, range, summary })
  }
  // 没有幕标题时，从故事主线里按「三幕」关键词切不出可信结构，保持为空，由页面提示 AI 整理。
  return { mainline, acts, endingHanger }
}

function parseWorldRules(text) {
  const block = sectionBlock(text, ['规则', '世界规则'])
  const rules = []
  for (const line of block) {
    const cells = line.split(/[：:]/)
    if (cells.length < 2) continue
    const name = cells.shift().replace(/^[-*·•\s]+/, '').trim()
    const detail = cells.join('：').trim()
    if (name && detail) rules.push({ name, detail })
  }
  return rules
}

function sectionBlock(text, keys) {
  const result = []
  let active = false
  const matcher = new RegExp('^[\\s#>*【\\[『「]*(' + keys.map(escapeRegExp).join('|') + ')[】\\]』」*]*\\s*[：:]?\\s*(.*)$')
  for (const raw of lines(text)) {
    const line = raw.trim()
    if (!line) continue
    const match = line.match(matcher)
    if (match) {
      active = true
      if (cleanText(match[2])) result.push(cleanText(match[2]))
      continue
    }
    if (!active) continue
    if (/^[#>*【\[『「]*(?:故事简介|主要人物|人物关系|重要道具档案|道具档案|写法基线|故事主线|结尾悬念|第一幕|第二幕|第三幕)/.test(line)) { active = false; continue }
    result.push(line)
  }
  return result
}

/** ledger → Blueprint：旧作品无结构化资料时按台账宽松还原，解析不出的字段留空。 */
export function ledgerToBlueprint(ledger) {
  const source = ledger && typeof ledger === 'object' ? ledger : {}
  const characters = parseCharacterBlocks(source.characters)
  const props = parsePropsText(source.props)
  const state = parseStateBoard(source.stateBoard)
  const outlineText = cleanText(source.outline)
  const outline = parseOutlineText(outlineText)
  const episodeCards = outlineChapters(outlineText)
  // 旧台账的「剧本纲」是分集事件卡：主线取第一张卡，不伪造三幕结构。
  const firstCard = episodeCards[0]
  const worldBlock = labelledValue(source.stateBoard, ['世界与规则'])
  const worldRules = parseWorldRules(state.world || '')
  const summary = cleanText(source.storySummary)
  return normalizeBlueprint({
    status: 'confirmed',
    storyCore: {
      logline: firstSentence(summary),
      summary,
      coreConflict: state.coreConflict,
      narrativeStyle: cleanText(source.styleGuide).split('\n')[0] || '',
      contentBoundary: cleanText(source.styleGuide).split('\n')[1] || '',
      endingTone: state.endingTone
    },
    world: {
      setting: state.world || worldBlock || '',
      rules: worldRules,
      constraints: compact(source.threads || source.foreshadow)
    },
    outline: {
      mainline: outline.mainline || firstCard?.title || firstSentence(summary),
      acts: outline.acts,
      endingHanger: outline.endingHanger
    },
    characters,
    items: props,
    relations: relationsFromLines(source.relations, characters),
    planEpisodes: state.planEpisodes || 12,
    minutesPerEpisode: state.minutes || 2,
    updatedAt: cleanText(source.updateTime) || new Date().toISOString()
  })
}

function parseStateBoard(value) {
  const text = cleanText(value)
  const plan = text.match(/计划集数\s*[=＝:：]\s*(\d{1,2})/)
  const minutesMatch = text.match(/单集时长\s*[=＝:：]\s*([\d.]+)/)
  const world = text.match(/世界与规则[：:]\s*([\s\S]*?)(?:\n(?:结局基调|核心冲突)[：:]|$)/)
  return {
    planEpisodes: plan ? Number(plan[1]) : 0,
    minutes: minutesMatch ? Number(minutesMatch[1]) : 0,
    coreConflict: labelledValue(text, LABELS.coreConflict),
    endingTone: labelledValue(text, LABELS.endingTone),
    world: world ? cleanText(world[1]) : ''
  }
}

/** 章级元数据：只引用作品级人物/物品 key，名称永远取主数据，避免双写漂移。 */
export const emptyChapterMeta = chapterNo => ({
  chapterNo: Number(chapterNo) || 1,
  cast: [],
  items: [],
  edges: [],
  generatedAt: '',
  source: 'manual'
})

export function normalizeChapterMeta(raw, chapterNo = 1) {
  const source = raw && typeof raw === 'object' ? raw : {}
  return {
    chapterNo: Number(source.chapterNo) || Number(chapterNo) || 1,
    cast: (Array.isArray(source.cast) ? source.cast : []).map(entry => ({
      key: cleanText(entry?.key),
      name: cleanText(entry?.name),
      role: cleanText(entry?.role),
      change: cleanText(entry?.change)
    })).filter(entry => entry.key),
    items: (Array.isArray(source.items) ? source.items : []).map(entry => ({
      key: cleanText(entry?.key),
      name: cleanText(entry?.name),
      role: cleanText(entry?.role),
      change: cleanText(entry?.change)
    })).filter(entry => entry.key),
    edges: (Array.isArray(source.edges) ? source.edges : []).map(edge => ({
      a: cleanText(edge?.a),
      b: cleanText(edge?.b),
      label: cleanText(edge?.label) || '关系待补充',
      dash: edge?.dash === true,
      color: cleanText(edge?.color) || '#52758d'
    })).filter(edge => edge.a && edge.b && edge.a !== edge.b),
    generatedAt: cleanText(source.generatedAt),
    aiSummary: cleanText(source.aiSummary),
    source: source.source === 'ai' ? 'ai' : 'manual'
  }
}

/**
 * AI 创作抽屉提示词：
 * - write：小说/剧本文本，注入作品资料、本章概要、上一章末尾；
 * - storyboard：逐镜换行，后端只有 `script` 入参，因此拼成可直接投喂的分镜指令。
 */
export function studioWritePrompt({ mode = 'text', refs = {}, work, blueprint, chapter, ledger, prevChapter = '', instruction = '' }) {
  const data = normalizeBlueprint(blueprint)
  const castNames = (chapter?.cast || []).map(entry => data.characters.find(character => character.key === entry.key)?.name).filter(Boolean)
  const ledgerBlock = refs.work === false ? '' : (ledger ? ledgerPromptBlockByCast(ledger, castNames) : '')
  const summaryBlock = refs.summary === false ? '' : cleanText(chapter?.summary) ? `【本章概要】\n${cleanText(chapter.summary)}` : ''
  const prevBlock = refs.prev ? cleanText(prevChapter) ? `【上一章末尾（承接语气与处境，勿重复）】\n${chapterTail(prevChapter)}` : '' : ''
  const title = cleanText(work?.title) || '本作品'
  const chapterTitle = cleanText(chapter?.chapterTitle) || `第 ${chapter?.chapterNo || 1} `
  const requirement = cleanText(instruction) || (mode === 'text' ? '依据已选资料，写完整的一章。' : '依据已选资料，拆成分镜页可用的行。')
  const head = mode === 'text'
    ? `请写《${title}》${chapterTitle}的正文，只写这一章：以动作和对白推进，开头直接进入场景，结尾留一个具体钩子，不超过 1500 字。`
    : `请把《${title}》${chapterTitle}拆成可直接拍摄的分镜。每镜一行，格式为「镜号 景别｜画面与动作｜运镜与声音」，只输出分镜行。`
  return [head, ledgerBlock, summaryBlock, prevBlock, `【作者要求】\n${requirement}`].filter(Boolean).join('\n\n')
}

/** 分镜接口只有 script 必填：把参考资料与本章内容拼成一段可直接送模型的剧本。 */
export function studioStoryboardScript({ refs = {}, work, blueprint, chapter, ledger, prevChapter = '', currentContent = '', instruction = '' }) {
  const data = normalizeBlueprint(blueprint)
  const castNames = (chapter?.cast || []).map(entry => data.characters.find(character => character.key === entry.key)?.name).filter(Boolean)
  const ledgerBlock = refs.work === false ? '' : (ledger ? ledgerPromptBlockByCast(ledger, castNames) : '')
  const summaryBlock = refs.summary === false ? '' : cleanText(chapter?.summary) ? `【本章概要】\n${cleanText(chapter.summary)}` : ''
  const prevBlock = refs.prev && cleanText(prevChapter) ? `【上一章末尾】\n${chapterTail(prevChapter)}` : ''
  const body = cleanText(currentContent) || cleanText(chapter?.summary)
  return [
    `本章为《${cleanText(work?.title) || '本作品'}》${cleanText(chapter?.chapterTitle) || `第 ${chapter?.chapterNo || 1} 章`}。请拆成分镜。`,
    ledgerBlock,
    summaryBlock,
    prevBlock,
    body ? `【本章文本】\n${body}` : '',
    cleanText(instruction) ? `【分镜要求】\n${cleanText(instruction)}` : '【分镜要求】逐镜换行，标注景别与运镜。'
  ].filter(Boolean).join('\n\n')
}

/** 正文插入：格式化文档追加段落，纯文本保持空行分隔；不覆盖已有内容。 */
export function appendToDocument(content, text) {
  const addition = cleanText(text)
  if (!addition) return str(content)
  const escape = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const paragraphs = addition.split(/\n{2,}/).map(part => part.trim()).filter(Boolean)
    .map(part => `<p>${escape(part).replace(/\n/g, '<br>')}</p>`).join('')
  if (isFormattedDocument(content)) return str(content).replace(/<\/div>\s*$/, paragraphs + '</div>')
  return [str(content).trim(), addition].filter(Boolean).join('\n\n')
}

/** 分镜行号列表：取每行行首的镜号，用于「单镜优化」的下拉选择。 */
export function shotNumbers(content) {
  const nos = []
  for (const line of String(content || '').split(String.fromCharCode(10))) {
    const match = line.match(/^[ 	]*(\d{1,4})/)
    if (match) nos.push(Number(match[1]))
  }
  return nos.filter(no => no > 0)
}

/** 单镜替换：按行首镜号找到目标行（找不到时按序号折算），只替换这一行，其余保持原样。 */
export function replaceShot(existing, shotNo, text) {
  const target = Number(shotNo) || 0
  const replacement = parseStoryboardShotTexts(text).join(' ')
  if (!target || !replacement) return { content: String(existing || ''), replaced: false }
  const lines = String(existing || '').split(String.fromCharCode(10))
  let index = lines.findIndex(line => Number((line.match(/^[ 	]*(\d{1,4})/) || [])[1]) === target)
  if (index < 0) {
    const numbered = lines.map((line, i) => ({ i, no: Number((line.match(/^[ 	]*(\d{1,4})/) || [])[1]) || 0 })).filter(item => item.no > 0)
    const byOrder = numbered.find(item => item.no === target) || numbered[target - 1]
    if (byOrder) index = byOrder.i
  }
  if (index < 0) return { content: String(existing || ''), replaced: false }
  const prefix = String((lines[index].match(/^[ 	]*(\d{1,4})/) || [])[1] || String(target).padStart(2, '0'))
  lines[index] = `${prefix} ${replacement}`.trim()
  return { content: lines.join(String.fromCharCode(10)), replaced: true }
}

const SHOT_FIELD_RE = /^(景别|运镜|镜头运动|拍摄手法|时长|画面内容|画面|台词|旁白|音效\/配乐|音效|配乐|转场|场景|人物|动作|镜头)[：:]/

/**
 * 分镜文本按镜号切分：只有镜号行（镜号N / 第N镜 / 【N】/ 行首编号）开启新镜头，
 * 其后的景别、运镜、时长、画面等字段行都归属当前镜头；首个镜号前的表头
 * （章节名、场次）不是镜头，直接舍弃。整段没有任何镜号时回退逐行一镜。
 */
export function parseStoryboardShotTexts(incoming) {
  const lines = String(incoming || '').split(String.fromCharCode(10)).map(line => line.trim()).filter(Boolean)
  const shots = []
  let current = null
  for (const line of lines) {
    const start = line.match(/^(?:镜号|镜头|shot)\s*\.?\s*\d{1,4}\b\s*[.、:：|｜-]?\s*(.*)$/i)
      || line.match(/^第\s*\d{1,4}\s*镜\s*[.、:：|｜-]?\s*(.*)$/)
      || line.match(/^[【\[]\s*\d{1,4}\s*[】\]]\s*(.*)$/)
      || line.match(/^\d{1,4}\s*[.、:：|｜]\s*(.*)$/)
      || line.match(/^\d{1,4}\s{1,3}(\S.*)$/)
    if (start) {
      current = [start[1] || '']
      shots.push(current)
    } else if (current) {
      current.push(line)
    }
    // current 为 null：首镜前的表头行，舍弃
  }
  if (!shots.length) {
    return lines.map(line => line.replace(/^\s*\d{1,4}\s*[.、:：|｜]?\s*/, '').trim()).filter(Boolean)
  }
  return shots.map(parts => parts.filter(Boolean).map((part, index) => {
    if (index === 0) return part
    return SHOT_FIELD_RE.test(part) ? `｜${part}` : ` ${part}`
  }).join('').trim()).filter(Boolean)
}

/** 整章重做：按镜号解析后从 01 起重新编号，整表替换原分镜（旧分镜由生成前确认删除）。 */
export function replaceStoryboard(incoming) {
  const rows = parseStoryboardShotTexts(incoming)
  if (!rows.length) return { content: '', added: 0 }
  return { content: rows.map((line, index) => `${String(index + 1).padStart(2, '0')} ${line}`).join(String.fromCharCode(10)), added: rows.length }
}

/** 章节三态指示灯：概（概要非空）/ 文（去空白 ≥20 字）/ 镜（分镜非空且可读）。 */
export function chapterStatusDots(chapter, storyboard) {
  const summary = cleanText(chapter?.summary)
  const text = cleanText(chapter?.plainText ?? chapter?.content)
  const board = storyboard && storyboard.readable === false ? '' : cleanText(storyboard?.content)
  return [
    { key: 'summary', label: '概', on: Boolean(summary) },
    { key: 'text', label: '文', on: text.replace(/\s/g, '').length >= 20 },
    { key: 'storyboard', label: '镜', on: Boolean(board) }
  ]
}

/** 底部状态栏统计：正文字数、分镜行数、本章人物/物品/关系数。 */
export function chapterStats({ chapter, storyboard, meta } = {}) {
  const content = cleanText(chapter?.plainText ?? chapter?.content)
  const shots = cleanText(storyboard?.content).split('\n').filter(line => line.trim()).length
  return {
    words: content.replace(/\s/g, '').length,
    shots,
    cast: meta?.cast?.length || 0,
    items: meta?.items?.length || 0,
    relations: meta?.edges?.length || 0,
    summaryWords: cleanText(chapter?.summary).replace(/\s/g, '').length
  }
}
