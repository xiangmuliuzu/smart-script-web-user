import test from 'node:test'
import assert from 'node:assert/strict'
import {
  appendToDocument,
  characterLedgerLine,
  chapterStats,
  chapterStatusDots,
  emptyBlueprint,
  firstSentence,
  itemLedgerLine,
  labelledValue,
  ledgerToBlueprint,
  nameKey,
  normalizeBlueprint,
  parseCharacterBlocks,
  parseOutlineText,
  parsePropsText,
  parseRelationLines,
  parseStoryboardShotTexts,
  replaceStoryboard,
  studioStoryboardScript,
  studioWritePrompt
} from '../src/utils/blueprint.js'
import { hasSeenAiSummaryHint, markAiSummaryHintSeen } from '../src/composables/useBlueprint.js'

const BLUEPRINT = () => normalizeBlueprint({
  storyCore: {
    logline: '一个被未来留言牵着走的深夜主播。',
    summary: '沈岚收到来自未来的留言，试图改变事故。',
    coreConflict: '想改变未来，却必须面对未来由自己造成。',
    narrativeStyle: '都市悬疑，少旁白。',
    contentBoundary: '弱化血腥描述。',
    endingTone: '克制的开放结局。'
  },
  world: {
    setting: '旧电台信号只在凌晨 00:13 出现。',
    rules: [{ name: '信号时间', detail: '每天凌晨出现 13 秒。' }],
    constraints: ['不写场景头', '人物不能直接知道规则']
  },
  outline: {
    mainline: '12 集围绕未来留言推进。',
    acts: [{ name: '第一幕', range: '1–4 集', summary: '建立规则。' }],
    endingHanger: '最后一条留言来自未来的沈岚。'
  },
  characters: [
    { name: '沈岚', age: '32', gender: '女', role: '深夜电台主播', goal: '阻止事故', trait: '克制', secret: '父亲与旧事故有关', growth: '从控制到承担' },
    { name: '周启', role: '录音设备维修师', goal: '修复收音机', trait: '沉默', secret: '隐瞒录音', growth: '从旁观到承担' }
  ],
  items: [
    { name: '旧磁带', icon: 'tape', count: '1盒', owner: '沈岚', state: '在手', desc: '父亲留下的录音带', track: [{ chapterNo: 1, event: '发现' }] }
  ],
  relations: [
    { a: nameKey('c', '沈岚'), b: nameKey('c', '周启'), label: '旧识 · 互相隐瞒', dash: true }
  ],
  planEpisodes: 12,
  minutesPerEpisode: 2
})

const LEDGER = {
  storySummary: '沈岚收到来自未来的留言，试图改变事故。',
  characters: '沈岚（32/女）：深夜电台主播｜｜克制｜阻止事故｜从控制到承担｜父亲与旧事故有关\n周启：录音设备维修师｜｜沉默｜修复收音机｜从旁观到承担｜隐瞒录音',
  relations: '沈岚 ↔ 周启：旧识 · 互相隐瞒',
  props: '旧磁带｜1盒｜沈岚｜在手｜父亲留下的录音带',
  styleGuide: '都市悬疑，少旁白。\n弱化血腥描述。',
  outline: '故事主线：12 集围绕未来留言推进。\n第一幕（1–4 集）：建立规则。\n结尾悬念：最后一条留言来自未来的沈岚。',
  stateBoard: '计划集数=12 集；单集时长=2 分钟。\n核心冲突：想改变未来，却必须面对未来由自己造成。\n世界与规则：\n世界观：旧电台信号只在凌晨 00:13 出现。\n信号时间：每天凌晨出现 13 秒。\n结局基调：克制的开放结局。'
}

test('ledgerToBlueprint parses structured ledger fields accurately', () => {
  const back = ledgerToBlueprint(LEDGER)
  assert.deepEqual(back.characters.map(character => character.name), ['沈岚', '周启'])
  assert.equal(back.characters[0].role, '深夜电台主播')
  assert.equal(back.characters[0].goal, '阻止事故')
  assert.equal(back.characters[0].growth, '从控制到承担')
  assert.equal(back.characters[1].secret, '隐瞒录音')
  assert.deepEqual(back.items.map(item => [item.name, item.count, item.state]), [['旧磁带', '1盒', '在手']])
  assert.equal(back.relations.length, 1)
  assert.equal(back.relations[0].dash, true)
  assert.equal(back.planEpisodes, 12)
  assert.equal(back.minutesPerEpisode, 2)
  assert.equal(back.storyCore.coreConflict, '想改变未来，却必须面对未来由自己造成。')
  assert.equal(back.outline.mainline, '12 集围绕未来留言推进。')
  assert.deepEqual(back.outline.acts.map(act => act.name), ['第一幕'])
})

test('ledgerToBlueprint degrades old free-text ledgers without throwing', () => {
  const blueprint = ledgerToBlueprint({
    storySummary: '旧作品简介。',
    characters: '顾守山（45/男）：班主｜严肃｜护短｜守住傩戏｜从守旧到放手\n顾星宇（16/男）：学徒｜倔强｜想离开｜学会承担',
    relations: '顾守山 ↔ 顾星宇：父子\n林素 ↔ 顾守山：旧识',
    props: '傩面具｜十二面｜顾守山｜在手｜明代木雕\n铜钥匙｜1把｜雷老幺｜已交付给吴德贵｜黄铜',
    styleGuide: '第三人称限知\n不用全角括号补叙',
    outline: '第1集：雨夜铜铃\n本集事件：祠堂发现铜铃\n第2集：旧照片\n翻出老照片'
  })
  assert.equal(blueprint.characters.length, 2)
  assert.equal(blueprint.items.length, 2)
  // 林素不在人物卡里，不能凭空生成关系边。
  assert.equal(blueprint.relations.length, 1)
  assert.equal(blueprint.storyCore.narrativeStyle, '第三人称限知')
  assert.equal(blueprint.storyCore.contentBoundary, '不用全角括号补叙')
  assert.match(blueprint.outline.mainline, /雨夜铜铃|旧作品简介/)
  assert.equal(blueprint.storyCore.summary, '旧作品简介。')
  // 空台账也必须有完整结构。
  const empty = ledgerToBlueprint(null)
  assert.deepEqual(empty.characters, [])
  assert.deepEqual(empty.items, [])
  assert.equal(empty.planEpisodes, 12)
})

test('normalizeBlueprint clamps numbers and drops malformed entries', () => {
  const blueprint = normalizeBlueprint({
    planEpisodes: 999,
    minutesPerEpisode: 7,
    characters: [{ name: '' }, { name: '沈岚' }, { name: '沈岚' }],
    items: [{ name: '磁带', track: [{ event: '' }, { chapterNo: 2, event: '被转录' }] }],
    relations: [
      { a: 'a', b: 'a', label: '自环' },
      { a: 'a', b: 'missing', label: '悬空' }
    ]
  })
  assert.equal(blueprint.planEpisodes, 60)
  assert.equal(blueprint.minutesPerEpisode, 2)
  assert.equal(blueprint.characters.length, 3, '空名补「人物N」，同名不合并但 key 去重')
  assert.equal(new Set(blueprint.characters.map(item => item.key)).size, 3)
  assert.deepEqual(blueprint.items[0].track, [{ chapterNo: 2, event: '被转录' }])
  assert.deepEqual(blueprint.relations, [])
  assert.deepEqual(emptyBlueprint().characters, [])
})

test('studioWritePrompt honours the three reference toggles', () => {
  const blueprint = BLUEPRINT()
  const chapter = { chapterNo: 2, chapterTitle: '旧电台的回声', summary: '周启检修旧收音机。', cast: [] }
  const full = studioWritePrompt({ mode: 'text', refs: { work: true, summary: true, prev: true }, work: { title: '深夜频率' }, blueprint, chapter, ledger: LEDGER, prevChapter: '上一章的结尾。', instruction: '加强冲突' })
  assert.match(full, /请写《深夜频率》旧电台的回声的正文/)
  assert.match(full, /【重要道具档案/)
  assert.match(full, /【本章概要】\n周启检修旧收音机。/)
  assert.match(full, /上一章末尾（承接语气与处境，勿重复）】\n上一章的结尾。/)
  assert.match(full, /【作者要求】\n加强冲突/)

  const minimal = studioWritePrompt({ mode: 'text', refs: { work: false, summary: false, prev: false }, work: { title: '深夜频率' }, blueprint, chapter, ledger: LEDGER, prevChapter: '上一章', instruction: '' })
  assert.ok(!minimal.includes('重要道具档案'))
  assert.ok(!minimal.includes('本章概要'))
  assert.ok(!minimal.includes('上一章末尾'))
  assert.match(minimal, /依据已选资料，写完整的一章。/)

  const storyboard = studioStoryboardScript({ refs: { work: true, summary: true, prev: false }, work: { title: '深夜频率' }, blueprint, chapter, ledger: LEDGER, currentContent: '第一场正文' })
  assert.match(storyboard, /请拆成分镜/)
  assert.match(storyboard, /【本章文本】\n第一场正文/)
  assert.match(storyboard, /【分镜要求】/)
})

test('appendToDocument never overwrites existing writing', () => {
  assert.equal(appendToDocument('', '第一段\n\n第二段'), '第一段\n\n第二段')
  assert.equal(appendToDocument('旧文', '新段'), '旧文\n\n新段')
  const formatted = '<div data-script-document="1"><p>旧文</p></div>'
  const appended = appendToDocument(formatted, '新段\n下一行')
  assert.ok(appended.startsWith('<div data-script-document="1"><p>旧文</p><p>新段<br>下一行</p></div>'))
  assert.equal(appendToDocument('旧文', ''), '旧文')
})

test('storyboard parse splits only on shot numbers (headers dropped, fields stay with their shot)', () => {
  const multiline = [
    '第3集：大长老试探 分镜脚本',
    '镜号1｜景别：大远景｜运镜：固定｜时长：4秒｜画面内容：清晨演武场全景。',
    '镜号2',
    '景别：特写',
    '运镜：缓慢推近',
    '时长：6秒',
    '画面内容：大长老负手立于台上，衣袍被晨风吹动。'
  ].join('\n')
  const replaced = replaceStoryboard(multiline)
  assert.equal(replaced.added, 2)
  assert.ok(replaced.content.startsWith('01 景别：大远景｜运镜：固定｜时长：4秒｜画面内容：清晨演武场全景。'))
  assert.ok(replaced.content.includes('02 景别：特写｜运镜：缓慢推近｜时长：6秒｜画面内容：大长老负手立于台上，衣袍被晨风吹动。'))
  assert.ok(!replaced.content.includes('分镜脚本'))
  assert.ok(!replaced.content.includes('镜号'))
  assert.deepEqual(parseStoryboardShotTexts('特写｜红灯亮起\n中景｜沈默抬头'), ['特写｜红灯亮起', '中景｜沈默抬头'])
})

test('chapter helpers report status dots and foot statistics', () => {
  const dots = chapterStatusDots(
    { summary: '有概要', content: '<div data-script-document="1">正文超过二十个字的内容在这里</div>' },
    { content: '01 特写｜a', readable: true }
  )
  assert.deepEqual(dots.map(dot => [dot.label, dot.on]), [['概', true], ['文', true], ['镜', true]])
  const empty = chapterStatusDots({ summary: '', content: '' }, null)
  assert.deepEqual(empty.map(dot => dot.on), [false, false, false])
  assert.equal(chapterStatusDots({ content: '短' }, null)[1].on, false, '不足 20 字不算有正文')

  const stats = chapterStats({
    chapter: { plainText: '雨 夜 的 车 站' },
    storyboard: { content: '01 a\n\n02 b' },
    meta: { cast: [1, 2], items: [1], edges: [1, 2, 3] }
  })
  // 与后端 countWords 同口径：只去掉空白，'雨 夜 的 车 站' 共 5 个字符。
  assert.deepEqual(stats, { words: 5, shots: 2, cast: 2, items: 1, relations: 3, summaryWords: 0 })
})

test('small pure helpers behave predictably', () => {
  assert.equal(nameKey('c', '沈岚'), nameKey('c', '沈岚'))
  assert.notEqual(nameKey('c', '沈岚'), nameKey('c', '周启'))
  assert.equal(firstSentence('第一句。第二句。'), '第一句。')
  assert.equal(labelledValue('故事主线：一条主线', ['故事主线']), '一条主线')
  assert.equal(labelledValue('**故事主线**：另一条', ['故事主线']), '另一条')
  assert.equal(labelledValue('无关内容', ['故事主线']), '')
  assert.deepEqual(parsePropsText('旧磁带｜1盒｜沈岚｜在手\n\n'), [{ key: nameKey('i', '旧磁带'), name: '旧磁带', count: '1盒', owner: '沈岚', state: '在手', desc: '', note: '', icon: 'tape', track: [] }])
  assert.deepEqual(parseRelationLines('沈岚 ↔ 周启：旧识')[0], { aName: '沈岚', bName: '周启', label: '旧识' })
  assert.equal(typeof parseRelationLines('无效行'), 'object')
  const character = parseCharacterBlocks('沈岚（32/女）：主播｜清瘦｜克制')[0]
  assert.equal(character.role, '主播')
  assert.equal(character.appearance, '清瘦')
  assert.equal(character.trait, '克制')
  assert.deepEqual(parseOutlineText('第一幕（1–3 集）：开端\n第二幕：发展').acts.map(act => act.range), ['1–3 集', ''])
})

test('aiSummary hint seen state tracks per work and chapter', () => {
  assert.equal(hasSeenAiSummaryHint(901, 1), false)
  assert.equal(hasSeenAiSummaryHint(901, 2), false)
  assert.equal(hasSeenAiSummaryHint(902, 1), false)
  markAiSummaryHintSeen(901, 1)
  assert.equal(hasSeenAiSummaryHint(901, 1), true)
  assert.equal(hasSeenAiSummaryHint(901, 2), false)
  assert.equal(hasSeenAiSummaryHint(902, 1), false)
  assert.equal(hasSeenAiSummaryHint(0, 1), false)
  assert.equal(hasSeenAiSummaryHint(901, 0), false)
})

test('人物生图备注走台账第 7 格，写回与解析可对折', () => {
  const card = {
    name: '沈岚', age: '32', gender: '女', role: '主播', appearance: '清瘦', trait: '克制',
    goal: '', growth: '', secret: '', note: '左眼下泪痣，卫衣以墨绿为主'
  }
  assert.equal(characterLedgerLine(card), '沈岚（32/女）：主播｜清瘦｜克制｜｜｜｜左眼下泪痣，卫衣以墨绿为主')
  assert.equal(parseCharacterBlocks(characterLedgerLine(card))[0].note, card.note)
  // 没写备注就不留末格竖线，旧台账读回来是空串
  assert.equal(characterLedgerLine({ ...card, note: '' }), '沈岚（32/女）：主播｜清瘦｜克制｜｜｜')
  assert.equal(parseCharacterBlocks('沈岚（32/女）：主播｜清瘦｜克制')[0].note, '')
})

test('人物行的续写不会被误读成生图备注', () => {
  const ledger = '周启（40/男）：警察｜严肃｜寡言｜查清事故｜有成长｜藏着事\n后面这句是续写不是备注'
  const character = parseCharacterBlocks(ledger)[0]
  assert.equal(character.note, '')
  assert.equal(character.secret, '藏着事')
})

test('物品生图备注走台账第 6 格', () => {
  const item = { name: '旧磁带', count: '1盒', owner: '沈岚', state: '在手', desc: '明代木雕', note: '外壳有划痕，A 面手写标签' }
  assert.equal(itemLedgerLine(item), '旧磁带｜1盒｜沈岚｜在手｜明代木雕｜外壳有划痕，A 面手写标签')
  assert.equal(parsePropsText(itemLedgerLine(item))[0].note, item.note)
  assert.equal(itemLedgerLine({ ...item, note: '' }), '旧磁带｜1盒｜沈岚｜在手｜明代木雕')
})

test('台账还原出的资料对象带得上生图备注', () => {
  const blueprint = ledgerToBlueprint({
    characters: '沈岚（32/女）：主播｜清瘦｜克制｜｜｜｜墨绿卫衣',
    props: '旧磁带｜1盒｜沈岚｜在手｜明代木雕｜外壳有划痕'
  })
  assert.equal(blueprint.characters[0].note, '墨绿卫衣')
  assert.equal(blueprint.items[0].note, '外壳有划痕')
})
