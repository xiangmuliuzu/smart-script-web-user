const GAP_MS = 5 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const formatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Hong_Kong', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
})

export function chatMessageDate(message) {
  const value = message.createdAt ?? message.createTime
  if (value == null || value === '') return null
  const raw = typeof value === 'string' ? value.trim().replace(' ', 'T') : value
  // 没带时区的服务端时间按东八区解释，与浏览器所在时区无关。
  const local = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(raw)
  const date = new Date(local ? raw + '+08:00' : raw)
  return Number.isNaN(date.getTime()) ? null : date
}

export function chatTimeline(messages, now = Date.now()) {
  const today = formatter.format(now).slice(0, 10)
  const yesterday = formatter.format(now - DAY_MS).slice(0, 10)
  let previousTime = null
  let previousDay = ''

  return messages.map(message => {
    const date = chatMessageDate(message)
    let marker = null
    if (date) {
      const time = date.getTime()
      const [day, clock] = formatter.format(date).split(' ')
      if (previousTime === null || day !== previousDay || time - previousTime >= GAP_MS) {
        const [year, month, dayOfMonth] = day.split('-')
        const prefix = day === today ? '' : day === yesterday ? '昨天 ' :
          `${year === today.slice(0, 4) ? '' : `${year}年`}${Number(month)}月${Number(dayOfMonth)}日 `
        marker = { iso: date.toISOString(), label: prefix + clock }
      }
      previousTime = time
      previousDay = day
    }
    return { message, marker }
  })
}
