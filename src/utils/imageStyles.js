import { listAiImageStyles } from '../api/creator.js'

// 画风列表会话级缓存：管理端自建画风变化不频繁，取一次即可；失败按「无画风」处理，走默认提示词。
let cache = null
export async function loadImageStyles() {
  if (cache) return cache
  try {
    cache = await listAiImageStyles()
  } catch {
    cache = []
  }
  return cache
}
