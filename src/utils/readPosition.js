// 试读阅读位置（本地记忆）：按章节存滚动比例，按作品存最后读到的章节。
// 与 App 的 ReadingProgressStore 同口径——只记章节不记语义位置，游客同样生效，
// 不依赖登录态；滚动比例是 PC 弹窗场景的补充，关窗重开回到上次读到的位置。
// 章节正文若在重开后高度变化（如窗宽不同），按比例恢复比绝对像素更稳。

const POS_PREFIX = 'readpos:v1:'
const LAST_PREFIX = 'readlast:v1:'

function storageGet(key) {
  try { return localStorage.getItem(key) } catch { return null }
}
function storageSet(key, value) {
  try { localStorage.setItem(key, value) } catch { /* 隐私模式/配额等场景静默，进度不应打断阅读 */ }
}

const clampRatio = value => {
  const ratio = Number(value)
  return Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0
}

/** 元素当前滚动比例（0=顶部，1=底部）；不可滚动时为 0。 */
export function scrollRatioOf(el) {
  if (!el) return 0
  const max = el.scrollHeight - el.clientHeight
  return max > 0 ? clampRatio(el.scrollTop / max) : 0
}

/** 按比例恢复滚动位置；比例缺失/为 0 时不动作（从顶部读起）。 */
export function applyScrollRatio(el, ratio) {
  if (!el || !(ratio > 0)) return
  const max = el.scrollHeight - el.clientHeight
  if (max > 0) el.scrollTop = ratio * max
}

export function saveReadPosition(chapterId, ratio) {
  if (chapterId == null || chapterId === '') return
  storageSet(POS_PREFIX + chapterId, JSON.stringify({ ratio: clampRatio(ratio), updatedAt: Date.now() }))
}

export function loadReadPosition(chapterId) {
  if (chapterId == null || chapterId === '') return 0
  try {
    const parsed = JSON.parse(storageGet(POS_PREFIX + chapterId) || 'null')
    return clampRatio(parsed?.ratio)
  } catch { return 0 }
}

/** 记住某作品最后读到的章节，供再次打开时续读。 */
export function saveLastChapter(workId, chapterId) {
  if (workId == null || workId === '' || chapterId == null || chapterId === '') return
  storageSet(LAST_PREFIX + workId, String(chapterId))
}

export function loadLastChapter(workId) {
  if (workId == null || workId === '') return null
  return storageGet(LAST_PREFIX + workId) || null
}
