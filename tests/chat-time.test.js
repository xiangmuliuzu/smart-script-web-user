import test from 'node:test'
import assert from 'node:assert/strict'
import { chatMessageDate, chatTimeline } from '../src/utils/chatTime.js'

test('customer service shows the first time, five-minute gaps and a change of day', () => {
  const messages = [
    { createdAt: '2026-12-01 23:48:00' },
    { createdAt: '2026-12-01T15:52:59Z' },
    { createTime: '2026-12-01T23:57:59+08:00' },
    { createdAt: 'invalid' },
    { createdAt: '2026-12-02 00:00:00' }
  ]
  const rows = chatTimeline(messages, Date.parse('2026-12-02T08:00:00+08:00'))
  assert.deepEqual(rows.map(row => row.marker?.label ?? null), ['昨天 23:48', null, '昨天 23:57', null, '00:00'])
  assert.equal(rows[2].marker.iso, '2026-12-01T15:57:59.000Z')
})

test('older markers keep the full day and clock and use the year when needed', () => {
  const rows = chatTimeline([{ createdAt: '2025-11-17 14:58' }], Date.parse('2026-12-01T00:00:00+08:00'))
  assert.equal(rows[0].marker.label, '2025年11月17日 14:58')
  assert.equal(chatMessageDate({ createdAt: '2025-11-17 14:58' }).toISOString(), '2025-11-17T06:58:00.000Z')
})
