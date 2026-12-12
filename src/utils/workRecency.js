// 剧本页默认展示全部时间：时间筛选只在用户主动选择时收窄。
export const defaultWorkRecency = 0
export const workRecencyOptions = [
  { value: 3, label: '近三天' },
  { value: 7, label: '近七天' },
  { value: 30, label: '近一个月' },
  { value: 0, label: '全部时间' }
]

const localDay = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Hong_Kong', year: 'numeric', month: '2-digit', day: '2-digit'
})

// 以香港自然日计算，含今天。
export function workRecencyRange(days, now = new Date()) {
  if (!days) return {}
  const today = localDay.format(now)
  const earliest = new Date(today + 'T00:00:00Z')
  earliest.setUTCDate(earliest.getUTCDate() - days + 1)
  return { editedFrom: earliest.toISOString().slice(0, 10), editedThrough: today }
}
