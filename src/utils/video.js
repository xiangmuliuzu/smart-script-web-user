// 视频状态与作品状态同口径：tone 复用 off/wait/ok/bad，stamp 供印章样式使用。
export const videoStates = {
  draft: { label: '草稿', tone: 'off', stamp: 'draft', action: '提交审核' },
  reviewing: { label: '审核中', tone: 'wait', stamp: 'review', action: '查看进度' },
  approved: { label: '审核通过', tone: 'ok', stamp: 'passed', action: '发布' },
  revision: { label: '待修改', tone: 'bad', stamp: 'revise', action: '修改并重新提交' },
  rejected: { label: '待修改', tone: 'bad', stamp: 'revise', action: '修改并重新提交' },
  published: { label: '已发布', tone: 'ok', stamp: 'published', action: '查看详情' },
  offline: { label: '已下架', tone: 'off', stamp: 'draft', action: '查看详情' }
}
export const videoStateOf = status => videoStates[status] || { label: '状态待确认', tone: 'off', stamp: 'draft', action: '查看详情' }

// 生成状态与审核状态彼此独立：审核看 status，能否播放看 generationStatus。
export const generationStates = {
  submitting: { label: '正在提交生成', tone: 'wait', done: false },
  queued: { label: '排队生成中', tone: 'wait', done: false },
  running: { label: '生成中', tone: 'wait', done: false },
  succeeded: { label: '生成完成', tone: 'ok', done: true },
  failed: { label: '生成失败', tone: 'bad', done: false }
}
export const generationStateOf = status => generationStates[status] || { label: '等待生成', tone: 'off', done: false }

export const formatDuration = seconds => {
  const total = Number(seconds) || 0
  if (!total) return '—'
  const s = total % 60
  const m = Math.floor(total / 60) % 60
  const h = Math.floor(total / 3600)
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}

// 物品台账是自由文本，一行一件；空行与 # 注释行不展示。
export const ledgerLines = text => String(text || '')
  .split(/[\r\n]+/)
  .map(line => line.trim())
  .filter(line => line && !line.startsWith('#'))

// 人物出场次数按姓名出现在关联分镜正文里的次数统计（序章与设定不算出场）。
export function characterAppearances(characters, storyboards) {
  const text = (Array.isArray(storyboards) ? storyboards : []).map(s => s?.content || '').join('\n')
  return (Array.isArray(characters) ? characters : [])
    .map((c, index) => ({
      characterId: c.characterId,
      name: c.name,
      roleType: c.roleType,
      intro: c.intro,
      count: c.name ? text.split(c.name).length - 1 : 0,
      index
    }))
    .sort((a, b) => b.count - a.count || a.index - b.index)
    .map(({ index, ...row }) => row)
}
