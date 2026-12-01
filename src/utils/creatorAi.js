/**
 * 创作台账注入与大纲分段工具（与后端 WorkGenPromptSupport 同口径）。
 *
 * 提示词构建已收归后端（sys_ai_skill + AiServiceClient），本文件只保留
 * 前端展示层仍在复用的纯函数：台账注入块、上一章末尾、大纲分段解析。
 */

// ── 创作台账与续写注入（跨端共享：人物卡/关系/伏笔/时间线/道具/写法/未解线索） ──

/**
 * 台账注入块：道具档案与写法基线整段前置（它们是「主数据」，截断会让件数与文风失锚），
 * 其余流水类各取尾部（台账是追加式，最新事实在末尾，从头截只会注入第 1 集旧状态）。
 * 每类预算 = 剩余额度/6，超长标「（前略）」保留标签，避免只剩半句。
 */
export function ledgerPromptBlock(ledger, limit = 2400) {
  const source = ledger || {}
  const props = String(source.props || '').trim()
  const styleGuide = String(source.styleGuide || '').trim()
  const parts = []
  if (props) {
    parts.push(`【重要道具档案（件数、持有人、是否已交付以它为准，不得改数）】\n${props.length > 1400 ? props.slice(0, 1400) : props}`)
  }
  if (styleGuide) {
    parts.push(`【写法基线（沿用既有文风，不得中途换叙述方式）】\n${styleGuide.length > 400 ? styleGuide.slice(0, 400) : styleGuide}`)
  }
  const fields = [
    ['主要人物', source.characters],
    ['人物关系', source.relations],
    ['伏笔（埋在哪集/是否回收）', source.foreshadow],
    ['时间线', source.timeline],
    ['物品位置（逐集去向）', source.items],
    ['未解线索', source.threads],
  ]
  const remaining = Math.max(600, limit - props.length - styleGuide.length)
  const perField = Math.max(120, Math.floor(remaining / fields.length))
  const lines = fields
    .filter(([, value]) => String(value || '').trim())
    .map(([label, value]) => {
      const text = String(value).trim()
      return `${label}：\n${text.length > perField ? '（前略）' + text.slice(-perField) : text}`
    })
  if (!parts.length && !lines.length) return ''
  if (lines.length) parts.push('【创作台账（已定事实，不得冲突）】\n' + lines.join('\n\n'))
  const text = parts.join('\n\n')
  // 截断保留头部：道具档案与写法基线在前，绝不能被尾部流水挤掉。
  return text.length > limit + 400 ? text.slice(0, limit + 400) : text
}

/**
 * 按出场人物筛选注入：人物卡与关系只保留本集出场者，其余四类（伏笔/时间线/道具/线索）仍全量。
 * 这是 50 集量级的关键——设定库保留全量，正文只注入本集需要的 2-4 人。
 */
export function ledgerPromptBlockByCast(ledger, cast, limit = 1600) {
  const names = (cast || []).filter(Boolean)
  if (!names.length) return ledgerPromptBlock(ledger, limit)
  const source = ledger || {}
  const hitLines = (text) => String(text || '')
    .split(/\n/)
    .map(line => line.trim())
    .filter(line => line && names.some(name => line.includes(name)))
    .join('\n')
  let characters = hitLines(source.characters)
  if (!characters) characters = String(source.characters || '').trim().slice(-700)
  let relations = hitLines(source.relations)
  const parts = []
  if (characters) parts.push(`【本集出场人物（只写这几人，勿写未出场人物）】\n${characters}`)
  if (relations) parts.push(`【相关关系（仅本集出场人物）】\n${relations}`)
  const rest = ledgerPromptBlock({
    foreshadow: source.foreshadow,
    timeline: source.timeline,
    items: source.items,
    props: source.props,
    styleGuide: source.styleGuide,
    threads: source.threads,
  }, Math.max(900, limit - 900))
  if (rest) parts.push(rest)
  if (!parts.length) return ''
  const text = parts.join('\n\n')
  // 保留头部：出场人物与道具档案在前，不能被尾部的台账流水挤掉。
  return text.length > limit ? text.slice(0, limit) : text
}

/** 上一章正文末尾（默认 800 字），用作续写的承接锚点；过长会挤占模型输出额度。 */
export function chapterTail(content, limit = 800) {
  const text = String(content || '').trim()
  return text.length > limit ? text.slice(-limit) : text
}

/**
 * 把 AI 剧本结果拆成「故事简介 / 人物便签 / 剧本大纲」三块。
 * 标题前缀兼容 Markdown（##、**）、书名号【】『』「」，模型三种写法都会出现；
 * 从第一个「第N集：」起全部归大纲，避免设定段落混进事件卡。
 */
export function splitOutlineSections(content) {
  const src = String(content || '').replace(/\r\n?/g, '\n')
  const lines = src.split('\n')
  const heads = [
    { key: 'summary', re: /^[\s#*>【\[『「]*故事简介[】\]』」*]{0,3}\s*[：:]?\s*(.*)$/ },
    { key: 'people', re: /^[\s#*>【\[『「]*主要人物[】\]』」*]{0,3}\s*[：:]?\s*(.*)$/ },
    { key: 'relation', re: /^[\s#*>【\[『「]*人物关系[】\]』」*]{0,3}\s*[：:]?\s*(.*)$/ },
    { key: 'props', re: /^[\s#*>【\[『「]*(?:重要道具档案|道具档案)[】\]』」*]{0,3}\s*[：:]?\s*(.*)$/ },
    { key: 'styleGuide', re: /^[\s#*>【\[『「]*写法基线[】\]』」*]{0,3}\s*[：:]?\s*(.*)$/ },
    { key: 'notes', re: /^[\s#*>【\[『「]*人物便签[】\]』」*]{0,3}\s*[：:]?\s*(.*)$/ },
    { key: 'peopleUpdate', re: /^[\s#*>【\[『「]*(?:人物增补|新增人物|人物变化|人物与状态变化)[】\]』」*]{0,3}\s*[：:]?\s*(.*)$/ },
  ]
  const episodeHead = /^[\s#>*]*第\d{1,3}[集章][：:]/
  const buckets = { summary: [], people: [], relation: [], props: [], styleGuide: [], notes: [], peopleUpdate: [] }
  let current = null
  let episodeIndex = -1
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim()
    if (episodeHead.test(line)) { episodeIndex = i; break }
    const hit = heads.find(item => item.re.test(line))
    if (hit) {
      // 模型偶发把整段设定重写一遍再继续：同名段再次出现时用最新一份覆盖，
      // 否则「故事简介」会被拼成两版并排（用户看到两段自相矛盾的简介）。
      buckets[hit.key] = []
      current = hit.key
      const rest = line.replace(hit.re, '$1').trim()
      if (rest) buckets[current].push(rest)
      continue
    }
    if (current) buckets[current].push(line)
  }
  const summary = buckets.summary.join('\n').trim()
  const people = buckets.people.join('\n').trim()
  const relation = buckets.relation.join('\n').trim()
  const props = buckets.props.join('\n').trim()
  const styleGuide = buckets.styleGuide.join('\n').trim()
  const notes = buckets.notes.join('\n').trim()
  const peopleUpdate = buckets.peopleUpdate.join('\n').trim()
  const characterParts = []
  if (notes) characterParts.push(notes)
  if (people) characterParts.push('主要人物\n' + people)
  if (peopleUpdate) characterParts.push('人物增补\n' + peopleUpdate)
  if (relation) characterParts.push('人物关系\n' + relation)
  return {
    summary,
    characters: characterParts.join('\n\n').trim(),
    peopleUpdate,
    props,
    styleGuide,
    outline: episodeIndex >= 0 ? lines.slice(episodeIndex).join('\n').trim() : '',
  }
}
