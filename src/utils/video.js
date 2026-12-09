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

// 生成视频的风格模板：点选后写入提示词框，用户可继续自由修改。
export const videoStyleTemplates = [
  {
    id: 'cinematic-real',
    name: '电影写实',
    summary: '自然光、浅景深、胶片质感',
    prompt: '电影写实风格：自然光照明，浅景深，35mm 胶片质感，柔和的高光与细腻的暗部层次，人物肤色真实，色调略偏冷，带轻微颗粒感；镜头平稳，构图讲究，突出人物情绪与场景氛围。'
  },
  {
    id: 'ink-chinese',
    name: '水墨国风',
    summary: '墨色晕染、大量留白的东方美学',
    prompt: '水墨国风风格：画面如宣纸上的水墨写意，墨色浓淡晕染，大量留白，青绿与墨黑点缀，山石、云雾、衣袂线条流动；镜头缓慢推移，节奏从容，气氛空灵淡远。'
  },
  {
    id: 'anime-jp',
    name: '日系动画',
    summary: '清爽明亮的赛璐璐动画质感',
    prompt: '日系动画风格：赛璐璐上色的清爽画面，明快通透的色彩，柔和高光与边缘光，天空云层与光影通透，背景细节丰富；运镜轻快，人物表情生动，整体带一点治愈感。'
  },
  {
    id: 'animation-3d',
    name: '3D 动画',
    summary: '圆润造型、柔和打光的立体动画',
    prompt: '3D 动画风格：角色造型圆润可爱，材质细腻，PBR 渲染，柔和的三点布光与环境光遮蔽，色彩饱和但不过分鲜艳；镜头流畅，运动带轻微弹性，适合合家欢与奇幻题材。'
  },
  {
    id: 'noir',
    name: '黑色电影',
    summary: '高反差黑白、硬光与阴影',
    prompt: '黑色电影风格：高反差黑白影调，硬光从侧面或百叶窗切入，大面积阴影与微光勾勒轮廓，雾气与雨幕增强氛围，构图低角度、有压迫感；节奏克制，悬念感强。'
  },
  {
    id: 'documentary',
    name: '纪实纪录',
    summary: '手持跟拍、自然光、真实临场感',
    prompt: '纪实纪录风格：手持镜头轻微晃动跟拍，自然光与环境光，画面真实不修饰，色彩接近现实，保留环境声氛围；剪辑自然，像是在场记录正在发生的事。'
  }
]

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
