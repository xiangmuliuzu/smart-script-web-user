import test from 'node:test'
import assert from 'node:assert/strict'
import { roundCountdown, stagePauseCountdown, isTimerPaused } from '../src/utils/demand.js'

/* 交付进入审核后，后端不会实时顺延 sys_demand_stage.due_at（审核耗时在恢复计时时才补回），
   因此前端不得继续按 due_at 倒数，否则「还在验收」会被显示成「已逾期」。 */
const pausedDemand = {
  status: 'in_progress',
  dueAt: '2026-12-11 10:00:00',
  roundStatus: 'submitted',
  roundPauseAt: '2026-12-11 08:00:00'
}

test('审核暂停的任务行不再显示倒计时/已逾期，剩余取冻结值', () => {
  assert.equal(isTimerPaused(pausedDemand), true)
  const view = roundCountdown(pausedDemand)
  assert.equal(view.paused, true)
  assert.equal(view.overdue, false)
  assert.match(view.text, /计时已暂停 · 剩余 2 小时/)
  assert.doesNotMatch(view.text, /已逾期/)
})

test('未暂停（活动轮计时中）仍走实时倒计时', () => {
  const running = { status: 'in_progress', dueAt: '2099-01-01 00:00:00', roundStatus: 'pending' }
  assert.equal(isTimerPaused(running), false)
  const view = roundCountdown(running)
  assert.equal(view.paused, undefined)
  assert.match(view.text, /剩余/)
})

/* 轮次级：AI 审核段以 submittedAt 为冻结点；转人工时后端已把 AI 耗时补回 due_at，
   故改用 aiReviewedAt，两段算出的剩余必须一致，否则面板会在审核中途“凭空多出”一段时间。 */
test('轮次剩余在 AI 审核转人工后保持不变', () => {
  const ai = stagePauseCountdown({ status: 'ai_reviewing', dueAt: '2026-12-11 10:00:00', submittedAt: '2026-12-11 08:00:00' })
  const manual = stagePauseCountdown({
    status: 'submitted',
    dueAt: '2026-12-11 10:20:00',
    submittedAt: '2026-12-11 08:00:00',
    aiReviewedAt: '2026-12-11 08:20:00'
  })
  assert.match(ai.text, /^AI 审核中，计时已暂停 · 剩余 2 小时$/)
  assert.match(manual.text, /^验收中，计时已暂停 · 剩余 2 小时$/)
})

test('待交付与已驳回轮次不算暂停（计时仍在走）', () => {
  for (const status of ['pending', 'rejected', 'approved']) {
    assert.equal(stagePauseCountdown({ status, dueAt: '2026-12-11 10:00:00', submittedAt: '2026-12-11 08:00:00' }), null)
  }
})
