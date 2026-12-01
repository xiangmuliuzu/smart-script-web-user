import test from 'node:test'
import assert from 'node:assert/strict'
import { ledgerPromptBlock, ledgerPromptBlockByCast, chapterTail } from '../src/utils/creatorAi.js'

test('ledger block injects the nine shared facts and skips empty ones', () => {
  const block = ledgerPromptBlock({ characters: '顾守山 45岁', relations: '父子', foreshadow: '铜铃第3集埋', timeline: '', items: '房梁', threads: '照片背面' })
  assert.match(block, /【创作台账（已定事实，不得冲突）】/)
  assert.match(block, /主要人物：\n顾守山 45岁/)
  assert.match(block, /人物关系：\n父子/)
  assert.match(block, /物品位置（逐集去向）：\n房梁/)
  assert.doesNotMatch(block, /时间线/)
  assert.equal(ledgerPromptBlock({}), '')
})

test('props and style guide come first and survive long ledgers', () => {
  const props = '傩面具｜十二面｜顾守山｜在手｜明代木雕\n铜钥匙｜1把｜雷老幺｜已交付给吴德贵｜黄铜'
  const block = ledgerPromptBlock({ characters: '旧'.repeat(3000), props, styleGuide: '第三人称限知；短句' })
  assert.ok(block.indexOf('重要道具档案') < block.indexOf('创作台账'), '道具档案必须前置，不能被流水挤出')
  assert.ok(block.includes('傩面具｜十二面｜顾守山'), '件数行要完整保留')
  assert.ok(block.includes('铜钥匙｜1把｜雷老幺｜已交付给吴德贵'), '已交付状态要注入')
  assert.ok(block.includes('第三人称限知；短句'))
})

test('ledger block keeps the tail of each field, not the head', () => {
  const long = '旧'.repeat(400) + '最新状态'
  const block = ledgerPromptBlock({ characters: long })
  assert.ok(block.includes('最新状态'))
  assert.ok(!block.includes('旧'.repeat(400)))
})

test('cast filter injects only on-stage characters', () => {
  const ledger = {
    characters: '顾守山（45/男）：班主\n顾星宇（16/男）：学徒\n林素（40/女）：村医',
    relations: '顾守山 ↔ 顾星宇：父子\n林素 ↔ 顾守山：旧识',
  }
  const block = ledgerPromptBlockByCast(ledger, ['顾守山', '顾星宇'])
  assert.ok(block.includes('顾守山'))
  assert.ok(!block.includes('村医'), '未出场人物的人物卡不应注入正文提示词')
})

test('chapter tail keeps only the last 800 characters', () => {
  assert.equal(chapterTail('a'.repeat(1500)).length, 800)
  assert.equal(chapterTail('短文本'), '短文本')
})
