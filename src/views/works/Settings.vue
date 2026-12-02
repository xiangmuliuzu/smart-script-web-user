<template>
  <PortalLayer v-model="visible" title="作品设置" modal class="work-settings-dialog" :before-close="beforeClose">
    <form class="work-settings" @submit.prevent="save">
      <p class="settings-intro">完善作品信息，让更多读者发现你的故事。</p>
      <div class="settings-grid">
        <section class="cover-editor" aria-label="作品封面">
          <div class="cover-preview">
            <img v-if="form.cover && !coverFailed" :src="avatarUrl(form.cover) || form.cover" alt="作品封面" @error="coverFailed = true" />
            <div v-else class="cover-placeholder"><span aria-hidden="true">▧</span><small>{{ coverFailed ? '封面加载失败' : '暂无封面' }}</small></div>
          </div>
          <div class="cover-actions">
            <label class="cover-upload upload-control" :class="{ disabled: uploading }">
              <input type="file" accept="image/png,image/jpeg" :disabled="uploading || saving || generating" aria-label="上传作品封面" @change="uploadCover($event.target.files[0]); $event.target.value = ''" />
              <span>{{ uploading ? '上传中…' : form.cover ? '更换封面' : '上传封面' }}</span>
            </label>
            <button class="cover-gen" type="button" :disabled="generating || uploading || saving" @click="genCover">{{ generating ? 'AI 生成中…' : form.cover ? 'AI 重画封面' : 'AI 生成封面' }}</button>
            <p>建议 A4 比例（210:297）<br />支持 JPG、PNG，大小不超过 5 MB</p>
          </div>
        </section>
        <section class="settings-fields" aria-label="作品信息">
          <label class="field">书名<input v-model="form.title" maxlength="100" placeholder="请输入作品名称" /></label>
          <label class="field">简介<textarea v-model="form.summary" placeholder="介绍你的故事、人物或看点" /></label>
          <div class="settings-pricing">
            <div class="pricing-head"><span>合作方式</span><span>定价（元）</span></div>
            <label class="price-row">
              <span class="price-row__name"><b>非独家授权</b><small>仅授权一次，不可转授第三方</small></span>
              <input v-model.trim="form.priceNonExclusive" type="text" inputmode="decimal" placeholder="请输入价格" aria-label="非独家授权价格" />
            </label>
            <label class="price-row">
              <span class="price-row__name"><b>独家授权</b><small>同类型独家，不可再授权他人</small></span>
              <input v-model.trim="form.priceExclusive" type="text" inputmode="decimal" placeholder="请输入价格" aria-label="独家授权价格" />
            </label>
            <label class="price-row">
              <span class="price-row__name"><b>改编授权</b><small>含改编权，可进行短剧/影视等二次创作</small></span>
              <input v-model.trim="form.priceAdaptation" type="text" inputmode="decimal" placeholder="请输入价格" aria-label="改编授权价格" />
            </label>
          </div>
          <p class="settings-hint">三档需同时填写；作品详情页展示三档最低价「¥xx 起」，发起询盘时按所选授权类型展示对应价格。实际交易的授权范围以双方达成的协议为准。</p>
        </section>
      </div>
      <div class="settings-errors">
        <p v-if="error" class="note bad" role="alert">{{ error }}</p>
      </div>
      <div class="settings-footer">
        <button type="button" class="btn quiet" :disabled="saving || uploading || generating" @click="beforeClose(() => visible = false)">取消</button>
        <button class="btn" :disabled="saving || uploading || generating">{{ saving ? '保存中…' : '保存设置' }}</button>
      </div>
    </form>
  </PortalLayer>
</template>
<script setup>
import { computed, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { usePortal } from '../../utils/portal.js'
import { canEdit, validateFile, validateWork } from '../../utils/creator.js'
import PortalLayer from '../../components/PortalLayer.vue'
import { avatarUrl } from '../../utils/avatarUrl.js'
import { generateWorkCover } from '../../utils/assetImage.js'
const props = defineProps({ modelValue: Boolean, work: Object })
const emit = defineEmits(['update:modelValue', 'saved'])
const { api, user, handleError } = usePortal()
const visible = computed({ get: () => props.modelValue, set: value => emit('update:modelValue', value) })
const form = reactive({
  title: props.work.title,
  summary: props.work.summary || '',
  cover: props.work.cover || '',
  priceNonExclusive: props.work.priceNonExclusive == null ? '' : String(props.work.priceNonExclusive),
  priceExclusive: props.work.priceExclusive == null ? '' : String(props.work.priceExclusive),
  priceAdaptation: props.work.priceAdaptation == null ? '' : String(props.work.priceAdaptation),
})
const original = JSON.stringify(form)
const priceFields = () => [
  ['非独家授权', form.priceNonExclusive],
  ['独家授权', form.priceExclusive],
  ['改编授权', form.priceAdaptation],
]
const error = ref('')
const saving = ref(false)
const uploading = ref(false)
const generating = ref(false)
const coverFailed = ref(false)
async function beforeClose(done) {
  if (saving.value || uploading.value || generating.value) return
  if (JSON.stringify(form) !== original) { try { await ElMessageBox.confirm('作品设置尚未保存，确定离开？', '未保存的修改', { confirmButtonText: '放弃修改', cancelButtonText: '继续编辑' }) } catch { return } }
  done()
}
async function genCover() {
  if (generating.value || uploading.value || saving.value) return
  if (!String(form.title || '').trim()) { error.value = '请先填写书名，再让 AI 生成封面'; return }
  error.value = ''
  generating.value = true
  try {
    const url = await generateWorkCover({ key: props.work.workId, title: form.title, summary: form.summary, genre: props.work.genreName })
    form.cover = url
    coverFailed.value = false
  } catch (failure) { error.value = failure.message || '封面生成失败，请稍后重试' }
  finally { generating.value = false }
}
async function uploadCover(file) {
  if (!file || uploading.value) return
  error.value = validateFile(file, ['png', 'jpg', 'jpeg'], 5)
  if (error.value) return
  uploading.value = true
  try { const result = await api.value.upload(file, 'cover'); if (!result.url) throw new Error('封面上传响应缺少图片地址，请重试'); form.cover = result.url; coverFailed.value = false }
  catch (failure) { error.value = failure.message; await handleError(failure) }
  finally { uploading.value = false }
}
async function save() {
  if (saving.value || uploading.value || generating.value || !canEdit(user.value, props.work)) return
  error.value = validateWork(form)
  if (!error.value) {
    for (const [label, value] of priceFields()) {
      if (value === '' || value == null) { error.value = `请填写${label}价格`; break }
      if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(value) || Number(value) > 9999999999.99) {
        error.value = `${label}价格须为 0 到 9999999999.99，最多两位小数`
        break
      }
    }
  }
  if (error.value) return
  saving.value = true
  try { await api.value.updateWork(props.work.workId, { title: form.title, summary: form.summary, cover: form.cover, priceNonExclusive: form.priceNonExclusive, priceExclusive: form.priceExclusive, priceAdaptation: form.priceAdaptation }); ElMessage.success('作品设置已保存'); emit('saved'); visible.value = false }
  catch (failure) { error.value = failure.message; await handleError(failure) }
  finally { saving.value = false }
}
</script>

<style scoped>
:global(.work-settings-dialog) { background: var(--paper-2); border-radius: 6px; overflow: hidden; }
:global(.work-settings-dialog .el-dialog__body) { padding: 0; }
:global(.work-settings-dialog .el-dialog__header) { border-bottom: 0; padding-bottom: 0; }
:global(.work-settings-dialog .el-dialog__title) { font-size: 18px; }
.work-settings { color: var(--ink); }
.settings-intro { margin: 0; padding: 4px 24px 18px; color: var(--ink-3); font-size: 13px; border-bottom: 1px solid var(--rule); }
.settings-grid { display: grid; grid-template-columns: 280px minmax(0, 1fr); }
.cover-editor { min-width: 0; padding: 26px 24px; border-right: 1px solid var(--rule); }
.cover-preview { width: 100%; aspect-ratio: 210 / 297; overflow: hidden; background: var(--paper); border: 1px solid var(--rule); border-radius: 4px; }
.cover-preview img { display: block; width: 100%; height: 100%; object-fit: cover; }
.cover-placeholder { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; color: var(--ink-3); }
.cover-placeholder span { font-size: 38px; line-height: 1; }
.cover-placeholder small { font-size: 12px; }
.cover-upload { display: flex; align-items: center; justify-content: center; width: 100%; min-height: 40px; margin-top: 12px; padding: 8px 14px; color: white; background: var(--indigo); border: 1px solid var(--indigo); border-radius: 4px; font-size: 13px; font-weight: 500; line-height: 1.5; }
.cover-upload:hover { background: var(--indigo-dim); }
.cover-upload.disabled { opacity: .55; cursor: wait; }
.cover-gen { display: flex; align-items: center; justify-content: center; width: 100%; min-height: 40px; margin-top: 10px; padding: 8px 14px; color: var(--indigo); background: var(--paper); border: 1px solid var(--indigo); border-radius: 4px; font-size: 13px; font-weight: 500; line-height: 1.5; cursor: pointer; }
.cover-gen:hover:not(:disabled) { background: var(--indigo-wash); }
.cover-gen:disabled { opacity: .55; cursor: wait; }
.cover-actions p { margin: 12px 0 0; color: var(--ink-3); font-size: 12px; line-height: 1.7; }
.settings-fields { min-width: 0; padding: 26px 30px; }
.work-settings .field { margin: 0 0 18px; color: var(--ink-2); font-size: 13px; }
.work-settings .field input, .work-settings .field select, .work-settings .field textarea { margin-top: 7px; padding: 10px 11px; border-radius: 4px; }
.work-settings .field textarea { min-height: 110px; line-height: 1.7; }
.settings-pricing { border: 1px solid var(--rule); border-radius: 6px; overflow: hidden; background: var(--paper); }
.pricing-head { display: flex; justify-content: space-between; padding: 8px 12px; color: var(--ink-3); font-size: 12px; border-bottom: 1px solid var(--rule); }
.price-row { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-bottom: 1px solid var(--rule); }
.price-row:last-of-type { border-bottom: 0; }
.price-row__name { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; font-size: 13px; color: var(--ink-2); }
.price-row__name b { font-weight: 500; }
.price-row__name small { color: var(--ink-3); font-size: 11px; }
.price-row input { width: 160px; flex: none; margin-top: 0; padding: 8px 10px; border: 1px solid var(--rule); border-radius: 4px; background: var(--paper-2); }
@media (max-width: 520px) {
  .price-row { align-items: flex-start; flex-direction: column; gap: 8px; }
  .price-row input { width: 100%; }
}
.settings-hint { margin: 12px 0 0; color: var(--ink-3); font-size: 12px; line-height: 1.6; }
.settings-errors:not(:empty) { padding: 0 24px; }
.settings-footer { display: flex; justify-content: flex-end; gap: 12px; padding: 16px 24px; border-top: 1px solid var(--rule); }
.settings-footer .btn { min-width: 94px; }
@media (max-width: 640px) {
  .settings-grid { grid-template-columns: 1fr; }
  .cover-editor { display: flex; gap: 16px; align-items: center; padding: 18px; border-right: 0; border-bottom: 1px solid var(--rule); }
  .cover-preview { width: 100px; flex: none; }
  .cover-actions { flex: 1; min-width: 0; }
  .cover-upload { margin-top: 0; }
  .settings-fields { padding: 20px 18px; }
  .settings-intro { padding-left: 18px; padding-right: 18px; }
  .settings-footer { padding: 14px 18px; }
}
@media (max-width: 360px) { .price-row input { width: 100%; } }
</style>
