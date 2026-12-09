/**
 * 作品资料 AI 生图（创作者端）。
 *
 * 三视图按视角分开生成：先出正面，再以正面图为参考图出侧面、背面，保证同一角色一致。
 * 提示词吃 PC 人物卡/物品卡的结构化字段（name/role/age/gender/appearance、name/desc/state），
 * 生成走后端代理 `/api/v1/content/ai/generate-image`（与 App 同一链路，密钥不进浏览器）：
 * 服务端调方舟 Seedream、把成品转存 /profile 并按每张 50 积分扣费，前端直接拿永久相对地址入库；
 * 参考图传 /profile 相对地址即可（后端读取转 data URL 透传方舟）。
 */

import { upload, listImagePrompts, generateImage } from '../api/creator.js'
import { mediaUrl } from './avatarUrl.js'

export const CHARACTER_VIEWS = [
  { key: 'front', label: '正面', direction: '角色正面朝向镜头，五官与服装正面细节完整可见' },
  { key: 'side', label: '侧面', direction: '角色侧身 90 度站立，面朝画面左侧，侧脸轮廓、发型侧面轮廓与服装侧面完整可见' },
  { key: 'back', label: '背面', direction: '角色背对镜头直立，发型后部、服装背面设计与随身物品背面完整可见' }
]

const VIEW_CAPTION = { front: '正面（front view）', side: '侧面（side view）', back: '背面（back view）' }

/** 物品三视图：与人物同一套「正面定稿 → 参考图锁一致性 → 侧/背」链路。 */
export const ITEM_VIEWS = [
  { key: 'front', label: '主视', direction: '道具正面朝向镜头，整体造型与正面设计细节完整可见' },
  { key: 'side', label: '侧视', direction: '道具侧身摆放，侧面轮廓、厚度与侧面结构完整可见' },
  { key: 'back', label: '背视', direction: '道具背面朝向镜头，背部设计与扣件、接口等结构完整可见' }
]

const ITEM_VIEW_CAPTION = { front: '主视图（front view）', side: '侧视图（side view）', back: '背视图（back view）' }

/** 旧物品数据只存过单张 imageUrl：视作主视图兜底，重新生成三视图后由 front 覆盖。 */
export function itemViewUrls(item) {
  const legacy = str(item.imageUrl) && !item.threeViewUrls?.front ? { front: str(item.imageUrl) } : {}
  return { ...legacy, ...item.threeViewUrls }
}

// 竖幅 3:4，给头顶与脚下留边距，避免方形画布把人物挤成半身
const VIEW_SIZE = '1728x2304'

const VIEW_NEGATIVE = '半身像, 大腿以上, 膝盖以上, 特写, 近景, 身体被画面边缘裁切, 缺少脚部, 缺少头顶, 构图过紧, 多视角拼图, 文字, 标注, 水印, 有色背景'

const ITEM_NEGATIVE = '多个不同道具, 多视角拼图, 被画面边缘裁切, 文字, 标注, 水印, 手持的人, 复杂背景, 照片写实噪点'

const CROP_HINT = '\n重要修正：上一次取景过近，身体被画面边缘裁切。请把镜头明显拉远，'
  + '让角色完整全身（头顶发丝到鞋底）居于画面中央，头顶与脚下各保留一段明显的纯白边距。'

const str = value => (typeof value === 'string' ? value.trim() : value == null ? '' : String(value))

/* ───────── 提示词模板（管理端可编辑，运行时取词，失败回落内置默认） ───────── */
// styleId=0 为全局默认组；选择画风时优先该画风组，缺 key 回落默认组，再回落内置。
const templateBuckets = new Map()
const templateLoading = new Map()
function ensureBucket(sid) {
  if (templateLoading.has(sid)) return templateLoading.get(sid)
  const task = (async () => {
    const bucket = new Map()
    try {
      const rows = await listImagePrompts(sid || undefined)
      for (const row of rows || []) if (row?.promptKey) bucket.set(row.promptKey, String(row.content || ''))
    } catch { /* 取词失败不打断生图，下面全走内置默认 */ }
    templateBuckets.set(sid, bucket)
    return true
  })()
  templateLoading.set(sid, task)
  return task
}
function ensureImageTemplates(styleId = 0) {
  const sid = Number(styleId) || 0
  const tasks = [ensureBucket(0)]
  if (sid) tasks.push(ensureBucket(sid))
  return Promise.all(tasks)
}
function templateOf(key, styleId = 0) {
  const sid = Number(styleId) || 0
  const text = (sid ? templateBuckets.get(sid)?.get(key) : '') || templateBuckets.get(0)?.get(key)
  return text && text.trim() ? text : ''
}
// 替换后整段只剩「标签：」时删掉该段：画风模板常被写成整行且以「补充要求：{{notes}}」结尾，
// 留空时既不能吃掉整行正文，也不该留下没有内容的残标签。
const BARE_LABEL = /^[^：:]*[：:]\s*$/
function dropBareLabels(line) {
  return line.split(/(?<=[。；;])/).filter(part => !BARE_LABEL.test(part.trim())).join('')
}
/** 渲染 {{name}} 占位符；未知占位符原样保留，正文行全部保留（画风/补充由 withTail 追加）。 */
export function renderTemplate(text, vars) {
  return text
    .replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name) => (name in vars ? str(vars[name]) : match))
    .split('\n')
    .map(dropBareLabels)
    .filter(line => line.trim())
    .join('\n')
}
/** 画风与补充要求固定追加到提示词末尾；模板里若已写过同名标签则不重复追加。 */
export function withTail(text, style, notes) {
  const tail = []
  if (str(style) && !text.includes('整体画风')) tail.push(`整体画风：${str(style)}`)
  if (str(notes) && !text.includes('补充要求')) tail.push(`补充要求：${str(notes)}`)
  return [text, ...tail].filter(line => line.trim()).join('\n')
}
function characterVars(character, view, meta, style, notes) {
  const identity = [str(character.age), str(character.gender)].filter(Boolean).join('/')
  return {
    name: str(character.name) || '未命名角色',
    meta: `${identity ? `（${identity}）` : ''}${str(character.role) ? `，身份：${character.role}` : ''}`,
    appearance: str(character.appearance) || '按名字与身份做合理、克制的现代角色设计',
    viewCaption: VIEW_CAPTION[view],
    direction: meta.direction,
    style,
    notes
  }
}
function itemVars(item, view, meta, style, notes) {
  return {
    name: str(item.name) || '未命名道具',
    desc: str(item.desc) || str(item.state) || '按名字与用途做合理、克制的道具设计',
    state: str(item.state),
    viewCaption: ITEM_VIEW_CAPTION[view],
    direction: meta.direction,
    style,
    notes
  }
}
/** 负向词同样取管理端模板（画风组优先），缺失回落内置。 */
function negativeOf(key, fallback, styleId = 0) {
  return templateOf(key, styleId) || fallback
}

/** 人物单视角提示词：view 为 front 时无参考图，其余视角必须附正面参考图。 */
export function characterViewPrompt(character, view, { style = '', notes = '', styleId = 0 } = {}) {
  const meta = CHARACTER_VIEWS.find(item => item.key === view)
  if (!meta) throw new Error(`未知视角：${view}`)
  const remote = templateOf(view === 'front' ? 'ai.image.character_front' : 'ai.image.character_ref', styleId)
  if (remote) {
    const rendered = renderTemplate(remote, characterVars(character, view, meta, style, notes))
    if (rendered.trim()) return withTail(rendered, style, notes)
  }
  const identity = [str(character.age), str(character.gender)].filter(Boolean).join('/')
  const withRef = view !== 'front'
  return [
    `角色设定图（character sheet）：竖幅全身立绘（full-body turnaround），画面中必须有且仅有该角色从头到脚的完整身体——${VIEW_CAPTION[view]}。`,
    `角色：${str(character.name) || '未命名角色'}${identity ? `（${identity}）` : ''}${str(character.role) ? `，身份：${character.role}` : ''}`,
    `外观设定：${str(character.appearance) || '按名字与身份做合理、克制的现代角色设计'}`,
    `视角要求：${meta.direction}；双臂自然下垂，自然站立。`,
    '构图（最高优先级）：竖幅全身像，角色必须从头到脚完整入画——头顶发丝与双脚（含鞋子）都要清晰可见，并在头顶和脚下各留出少量空白边距；严禁大腿以上、膝盖以上的半身取景，严禁裁切头部、脚部或任何身体部位。',
    withRef
      ? '一致性：本图与参考图必须是完全同一个人——脸型五官、发型发色、服装款式与配色、体型比例、随身物品严格一致，只是把同一个身体换到该视角，不得换装、不得改发型、不得增删任何设计元素。'
      : '一致性：全身按真实人体比例设计，服装形态单一且确定，作为后续侧面、背面视角的定稿基准。',
    '硬性约束：整张画布只出现这一个角色的这一个视角；不得并排画多个视角、不得重复出现同一角色、不得有镜面分身或背景人物。',
    '画面：纯白无缝背景，均匀影棚光，无明显投影；角色设定稿风格，线条干净，服装与材质细节清晰。',
    '不要：只画大腿以上或膝盖以上的半身像、裁切掉脚部或头顶、任何文字与标注、水印、多余人物、镜面分身、同图多视角拼图、背景道具、畸形的手指。',
    style && `整体画风：${style}`,
    notes && `补充要求：${notes}`
  ].filter(Boolean).join('\n')
}

/** 物品单视角提示词：view 为 front 时无参考图，其余视角必须附主视图参考图锁同款。 */
export function itemViewPrompt(item, view, { style = '', notes = '', styleId = 0 } = {}) {
  const meta = ITEM_VIEWS.find(item2 => item2.key === view)
  if (!meta) throw new Error(`未知视角：${view}`)
  const remote = templateOf(view === 'front' ? 'ai.image.item_front' : 'ai.image.item_ref', styleId)
  if (remote) {
    const rendered = renderTemplate(remote, itemVars(item, view, meta, style, notes))
    if (rendered.trim()) return withTail(rendered, style, notes)
  }
  const withRef = view !== 'front'
  return [
    `道具设定图（prop sheet）：画面中只有这一个道具的这一个角度——${ITEM_VIEW_CAPTION[view]}，不得并排画多个角度。`,
    `道具：${str(item.name) || '未命名道具'}`,
    `外观描述：${str(item.desc) || str(item.state) || '按名字与用途做合理、克制的道具设计'}`,
    str(item.state) && `剧情状态（仅影响磨损与氛围，不改变款式）：${item.state}`,
    `视角要求：${meta.direction}。`,
    '构图（最高优先级）：道具的完整轮廓必须全部入画，四周留出明显空白边距，任何部件都不得被画面边缘裁切。',
    withRef
      ? '一致性：本图与参考图必须是完全同一个道具——尺寸比例、材质、颜色、磨损、工艺细节严格一致，只是把同一个物体换到该角度，不得增删任何部件或改配色。'
      : '一致性：造型、材质与配色以本图为准并单一确定，作为后续侧视、背视角度的定稿基准。',
    '画面：纯色中性背景（浅灰或白），均匀产品级打光，边缘清晰；道具设定稿风格，线条干净，材质细节清晰。',
    '不要：被裁切局部的道具、画面中出现第二个物体、文字与标注、水印、手持的人、复杂场景背景。',
    style && `整体画风：${style}`,
    notes && `补充要求：${notes}`
  ].filter(Boolean).join('\n')
}

/**
 * 单张生成：走后端代理，成功即已转存 /profile 并扣 50 积分。
 * 竖幅尺寸不被渠道支持时退回默认 2K，不让构图要求拖垮整次生成；
 * 积分不足的 400 文案由 request 抛出，交调用方提示，不做重试。
 */
async function callGenerate({ prompt, refs = [], size = '2K', negative = '' }) {
  const body = { prompt, refs, size }
  if (negative) body.negativePrompt = negative
  let shot
  try {
    shot = await generateImage(body)
  } catch (error) {
    if (size !== '2K' && /size|resolution|分辨率|参数|support|invalid/i.test(String(error?.message || ''))) {
      shot = await generateImage({ ...body, size: '2K' })
    } else {
      throw error
    }
  }
  const url = shot?.url || ''
  if (!url) throw new Error('生图服务未返回图片，请重试')
  window.dispatchEvent(new CustomEvent('points-changed'))
  return { url, view: mediaUrl(url) }
}

/** 纯白背景下扫描首末行的非白像素占比，判断人物是否被画面上下边缘裁切。 */
function edgeCoverage(src) {
  return new Promise(resolve => {
    const img = new Image()
    img.onload = () => {
      try {
        const w = 200
        const h = Math.max(1, Math.round((w * img.naturalHeight) / img.naturalWidth))
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        ctx.drawImage(img, 0, 0, w, h)
        const d = ctx.getImageData(0, 0, w, h).data
        const rowRatio = y => {
          let n = 0
          for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 4
            if (d[i] < 232 || d[i + 1] < 232 || d[i + 2] < 232) n++
          }
          return n / w
        }
        resolve({ top: rowRatio(0), bottom: rowRatio(h - 1) })
      } catch { resolve(null) }
    }
    img.onerror = () => resolve(null)
    img.src = src
  })
}

/** 疑似半身/裁切：画面底边或顶边被人物大面积占满（正常全身图应留纯白边距）。读不到像素时放行。 */
async function looksCropped(shot) {
  if (!shot.view) return false
  const edges = await edgeCoverage(shot.view)
  if (!edges) return false
  return edges.bottom > 0.15 || edges.top > 0.1
}

/** 浏览器侧把服务器图读成 data URL（证件照本地裁切用）。 */
async function toDataUrl(src) {
  const resp = await fetch(src)
  if (!resp.ok) throw new Error(`读取参考图失败（HTTP ${resp.status}）`)
  const blob = await resp.blob()
  return await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('参考图转 data URL 失败'))
    reader.readAsDataURL(blob)
  })
}

/** 浏览器裁切产物（证件照）转存服务器，库里只留 /profile 相对路径。 */
async function uploadBlob(blob, fileName) {
  const file = new File([blob], fileName, { type: blob.type || 'image/jpeg' })
  const result = await upload(file, 'cover')
  const url = result?.url || ''
  if (!url) throw new Error('图片上传服务器失败')
  return url
}

/** 参考图直接传 /profile 相对地址，后端读取转 data URL 透传方舟。 */
function refFor(shot) {
  if (shot.url) return shot.url
  throw new Error('正面图未返回可用参考图')
}

/**
 * 人物三视图：正面 → 侧面/背面（各带正面参考图）。
 * 每次生成后自动检测画面上下边缘是否吃掉身体，疑似半身/裁切则带修正语重试一次，
 * 两次都不合格直接报错，绝不静默交付半身图。
 * 后端已转存 /profile，返回的即入库地址；参考图直接回传该相对地址。
 * onProgress(viewKey, done|failed) 供 UI 展示逐张进度。
 */
export async function generateCharacterViews(character, { style = '', notes = '', styleId = 0, onProgress } = {}) {
  await ensureImageTemplates(styleId)
  const urls = {}
  const prompts = {}
  for (const meta of CHARACTER_VIEWS) {
    prompts[meta.key] = characterViewPrompt(character, meta.key, { style, notes, styleId })
  }
  const negative = negativeOf('ai.image.character_negative', VIEW_NEGATIVE, styleId)
  async function generateView(key, refs) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const shot = await callGenerate({
        prompt: prompts[key] + (attempt > 1 ? CROP_HINT : ''),
        refs,
        size: VIEW_SIZE,
        negative
      })
      if (!(await looksCropped(shot))) return shot
    }
    throw new Error(`${VIEW_CAPTION[key]}图连续两次构图被裁切，未生成全身像，请重试或精简外观描述`)
  }
  try {
    onProgress?.('front', 'running')
    const front = await generateView('front', [])
    const frontRef = refFor(front)
    urls.front = front.url
    onProgress?.('front', 'done')
    for (const key of ['side', 'back']) {
      onProgress?.(key, 'running')
      const shot = await generateView(key, [frontRef])
      urls[key] = shot.url
      onProgress?.(key, 'done')
    }
  } catch (error) {
    const stuck = CHARACTER_VIEWS.find(view => !urls[view.key])
    if (stuck) onProgress?.(stuck.key, 'failed')
    throw error
  }
  return urls
}

/**
 * 物品三视图：主视 → 侧视/背视（各带主视图参考图），链路与人物三视图一致。
 * onProgress(viewKey, running|done|failed) 供 UI 展示逐张进度。
 */
export async function generateItemViews(item, { style = '', notes = '', styleId = 0, onProgress } = {}) {
  await ensureImageTemplates(styleId)
  const urls = {}
  const prompts = {}
  for (const meta of ITEM_VIEWS) {
    prompts[meta.key] = itemViewPrompt(item, meta.key, { style, notes, styleId })
  }
  const negative = negativeOf('ai.image.item_negative', ITEM_NEGATIVE, styleId)
  try {
    onProgress?.('front', 'running')
    const front = await callGenerate({ prompt: prompts.front, refs: [], size: VIEW_SIZE, negative })
    const frontRef = refFor(front)
    urls.front = front.url
    onProgress?.('front', 'done')
    for (const key of ['side', 'back']) {
      onProgress?.(key, 'running')
      const shot = await callGenerate({ prompt: prompts[key], refs: [frontRef], size: VIEW_SIZE, negative })
      urls[key] = shot.url
      onProgress?.(key, 'done')
    }
  } catch (error) {
    const stuck = ITEM_VIEWS.find(view => !urls[view.key])
    if (stuck) onProgress?.(stuck.key, 'failed')
    throw error
  }
  return urls
}

/** 作品封面：竖幅 A4 比例的书籍封面插画，主题取书名/简介/题材，成品转存服务器。 */
export async function generateWorkCover(work, { style = '', notes = '' } = {}) {
  await ensureImageTemplates()
  const remote = templateOf('ai.image.cover')
  const rendered = remote
    ? renderTemplate(remote, { title: str(work.title) || '未命名作品', summary: str(work.summary), genre: str(work.genre), style, notes })
    : ''
  const prompt = rendered.trim() ? withTail(rendered, style, notes) : [
    '书籍封面插画（book cover illustration）：竖幅 3:4 构图，画面留有上方与下方的呼吸空间，适合叠加书名排版。',
    `书名：${str(work.title) || '未命名作品'}`,
    str(work.summary) && `故事简介：${work.summary}`,
    str(work.genre) && `题材：${work.genre}`,
    '内容：以故事的氛围、时代与核心意象为主视觉，构图有电影海报级的视觉焦点。',
    '画面：精致插画风，色彩统一，光影有层次；封面成品质感，边缘干净。',
    style && `整体画风：${style}`,
    notes && `补充要求：${notes}`
  ].filter(Boolean).join('\n')
  const negative = negativeOf('ai.image.cover_negative', '任何文字, 标题, 字母, 数字, 排版, 水印, logo, 立体书模型, 书脊, 手持的书, 模糊, 低分辨率')
  const shot = await callGenerate({ prompt, refs: [], size: VIEW_SIZE, negative })
  return shot.url
}

/**
 * 证件照不走 AI 生成，也没有单独入口：三视图（AI 生成或图库拆图）完成后自动调用，
 * 直接裁正面图，保留胸口以上，3:4 构图。
 * 按纯白背景扫描定位头顶与脚底，取人体上缘约 46%（头+肩+胸），横向按躯干质心居中。
 */
export async function generateIdPhoto(character) {
  const front = str(character.threeViewUrls?.front)
  if (!front) throw new Error('请先生成人物三视图，再从正面图裁剪证件照')
  const dataUrl = await toDataUrl(mediaUrl(front))
  const blob = await cropToIdPhoto(dataUrl)
  return uploadBlob(blob, `${str(character.key) || str(character.name) || 'character'}-idphoto.jpg`)
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('读取正面三视图失败'))
    img.src = src
  })
}

async function cropToIdPhoto(src) {
  const img = await loadImage(src)
  const full = { w: img.naturalWidth, h: img.naturalHeight }
  if (!full.w || !full.h) throw new Error('正面三视图尺寸不可读')
  const box = await figureBox(img, full)
  const top = Math.max(0, box.top - Math.round(full.h * 0.02))
  const chest = Math.min(full.h, box.top + Math.round((box.bottom - box.top) * 0.46))
  const cropH = chest - top
  let cropW = Math.round((cropH * 3) / 4)
  if (cropW > full.w) cropW = full.w
  const left = Math.min(Math.max(box.centerX - Math.round(cropW / 2), 0), full.w - cropW)
  const canvas = document.createElement('canvas')
  canvas.width = cropW
  canvas.height = cropH
  canvas.getContext('2d').drawImage(img, left, top, cropW, cropH, 0, 0, cropW, cropH)
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92))
  if (!blob) throw new Error('证件照裁剪失败')
  return blob
}

/** 在 200px 宽缩略图上按非白像素（阈值同三视图裁切检测）找人体上下缘与躯干水平质心。 */
function figureBox(img, full) {
  return new Promise(resolve => {
    const sw = 200
    const sh = Math.max(1, Math.round((sw * full.h) / full.w))
    const canvas = document.createElement('canvas')
    canvas.width = sw
    canvas.height = sh
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(img, 0, 0, sw, sh)
    const d = ctx.getImageData(0, 0, sw, sh).data
    const solid = (x, y) => {
      const i = (y * sw + x) * 4
      return d[i] < 232 || d[i + 1] < 232 || d[i + 2] < 232
    }
    const rowRatio = y => {
      let n = 0
      for (let x = 0; x < sw; x++) if (solid(x, y)) n++
      return n / sw
    }
    let top = 0
    let bottom = sh - 1
    while (top < sh - 1 && rowRatio(top) < 0.02) top++
    while (bottom > top && rowRatio(bottom) < 0.02) bottom--
    const mid = Math.min(sh - 1, top + Math.round((bottom - top) * 0.34))
    let leftEdge = -1
    let rightEdge = -1
    for (let y = mid; y < Math.min(sh, mid + 3); y++) {
      for (let x = 0; x < sw; x++) if (solid(x, y)) { leftEdge = leftEdge < 0 ? x : Math.min(leftEdge, x); break }
      for (let x = sw - 1; x >= 0; x--) if (solid(x, y)) { rightEdge = Math.max(rightEdge, x); break }
    }
    const centerX = leftEdge >= 0 && rightEdge > leftEdge
      ? Math.round(((leftEdge + rightEdge) / 2) * (full.w / sw))
      : Math.round(full.w / 2)
    resolve({
      top: Math.round(top * (full.h / sh)),
      bottom: Math.round(bottom * (full.h / sh)),
      centerX
    })
  })
}
