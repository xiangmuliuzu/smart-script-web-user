// 仅识别本编辑器输出的文档；历史纯文本中包含尖括号时保持原样。
export const documentPrefix = '<div data-script-document="1">'
export const isFormattedDocument = value => typeof value === 'string' && value.startsWith(documentPrefix) && value.endsWith('</div>')
const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
let lastDocInput = null
let lastDocOutput = ''

function decodeEntities(text) {
  if (!text.includes('&')) return text
  return text.replace(/&(?:(amp|lt|gt|quot|apos|nbsp)|#(\d+)|#x([0-9a-f]+));/gi, (match, named, dec, hex) => {
    if (named) return NAMED_ENTITIES[named.toLowerCase()] ?? match
    const code = dec ? Number.parseInt(dec, 10) : Number.parseInt(hex, 16)
    return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
  })
}

export function documentText(value) {
  const content = String(value || '')
  if (!isFormattedDocument(content)) return content
  if (content === lastDocInput) return lastDocOutput
  const text = content
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>|<\/(?:p|div|h[1-6]|li|blockquote)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
  const output = decodeEntities(text).trimEnd()
  lastDocInput = content
  lastDocOutput = output
  return output
}
