export const defaultWorkRecency = 3
export const workRecencyOptions = [
  { value: 3, label: '近三天' },
  { value: 7, label: '近七天' },
  { value: 30, label: '近一个月' },
  { value: 0, label: '全部时间' }
]

const localDay = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Hong_Kong', year: 'numeric', month: '2-digit', day: '2-digit'
})

function editDay(value) {
  if (value == null || value === '') return ''
  const text = String(value)
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(text) && !/T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)) {
    return text.slice(0, 10)
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : localDay.format(date)
}

// 以香港自然日计算，含今天。0 表示全部时间，也显示没有历史时间戳的作品。
export function workRecencyFilter(days, now = new Date()) {
  if (!days) return () => true
  const today = localDay.format(now)
  const earliest = new Date(today + 'T00:00:00Z')
  earliest.setUTCDate(earliest.getUTCDate() - days + 1)
  const firstDay = earliest.toISOString().slice(0, 10)
  return value => {
    const day = editDay(value)
    return day >= firstDay && day <= today
  }
}
