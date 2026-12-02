<template>
  <PortalLayer v-model="visible" title="删除作品" class="delete-work-dialog" modal size="min(520px, 94vw)" :before-close="beforeClose">
    <form :id="formId" class="delete-form" @submit.prevent="confirm">
      <p class="delete-question">确定删除<strong>《{{ work.title || '未命名作品' }}》</strong>吗？</p>
      <div class="delete-warning">
        <el-icon aria-hidden="true"><WarningFilled /></el-icon>
        <div>
          <strong>删除后无法自行恢复</strong>
          <p>作品会下架并从剧本列表移除。有关联订单、合同或付费记录的作品不能删除，请使用下架功能。</p>
        </div>
      </div>
      <div class="delete-verification">
        <label :for="formId + '-code'">验证码</label>
        <div class="captcha-row">
          <input :id="formId + '-code'" v-model="code" :aria-describedby="formId + '-hint'" placeholder="输入验证码" inputmode="numeric" autocomplete="one-time-code" maxlength="8" pattern="[0-9]{4,8}" required :disabled="busy" />
          <button type="button" class="btn quiet" :disabled="busy || countdown > 0" @click="sendCode">{{ countdown > 0 ? countdown + ' 秒后重发' : sending ? '发送中…' : '获取验证码' }}</button>
        </div>
        <p :id="formId + '-hint'" class="cost" aria-live="polite">{{ phoneMasked ? '验证码已发送至 ' + phoneMasked : '请使用绑定手机号或邮箱接收验证码。' }}</p>
        <p v-if="error" class="delete-error" role="alert">{{ error }}</p>
      </div>
    </form>
    <template #footer>
      <div class="delete-actions">
        <button type="button" class="btn quiet" :disabled="busy" @click="visible = false">取消</button>
        <button type="submit" :form="formId" class="btn delete-confirm" :disabled="busy">{{ deleting ? '删除中…' : '验证并删除' }}</button>
      </div>
    </template>
  </PortalLayer>
</template>
<script setup>
import { computed, onBeforeUnmount, ref, useId } from 'vue'
import { ElMessage } from 'element-plus'
import { WarningFilled } from '@element-plus/icons-vue'
import { usePortal } from '../../utils/portal.js'
import PortalLayer from '../../components/PortalLayer.vue'

const props = defineProps({ modelValue: Boolean, work: Object })
const emit = defineEmits(['update:modelValue', 'deleted'])
const { api, handleError } = usePortal()
const visible = computed({ get: () => props.modelValue, set: value => emit('update:modelValue', value) })
const formId = useId()
const code = ref('')
const phoneMasked = ref('')
const error = ref('')
const sending = ref(false)
const deleting = ref(false)
const countdown = ref(0)
const busy = computed(() => sending.value || deleting.value)
let timer
const codeErrors = { 40001: '验证码错误', 40002: '验证码已失效，请重新获取', 40901: '验证码已使用，请重新获取' }

function beforeClose(done) { if (!busy.value) done() }
async function sendCode() {
  if (busy.value || countdown.value > 0) return
  sending.value = true
  error.value = ''
  try {
    const result = await api.value.sendWorkDeletionCode(props.work.workId)
    if (result?.sent !== true) throw new Error('验证码发送失败，请稍后重试')
    phoneMasked.value = result.phoneMasked
    countdown.value = Number(result.cooldownSeconds) || 60
    clearInterval(timer)
    timer = setInterval(() => { if (--countdown.value <= 0) clearInterval(timer) }, 1000)
  } catch (failure) { error.value = failure.message; await handleError(failure) }
  finally { sending.value = false }
}
async function confirm() {
  if (busy.value) return
  if (!/^\d{4,8}$/.test(code.value.trim())) { error.value = '请输入正确格式的验证码'; return }
  deleting.value = true
  error.value = ''
  try {
    await api.value.deleteWork(props.work.workId, code.value.trim())
    ElMessage.success('作品已删除')
    visible.value = false
    emit('deleted')
  } catch (failure) { error.value = codeErrors[failure.code] || failure.message; await handleError(failure) }
  finally { deleting.value = false }
}
onBeforeUnmount(() => clearInterval(timer))
</script>

<style scoped>
:global(.portal-modal.delete-work-dialog) { --delete-dialog-padding: clamp(16px, 4vw, 24px); }
:global(.portal-modal.delete-work-dialog .el-dialog__header) { padding-inline-start: var(--delete-dialog-padding); }
:global(.portal-modal.delete-work-dialog .el-dialog__body) { padding: 18px var(--delete-dialog-padding); }
:global(.portal-modal.delete-work-dialog .el-dialog__footer) { flex: none; padding: 12px var(--delete-dialog-padding) 16px; border-top: 1px solid var(--rule); }
.delete-form { display: grid; gap: 16px; }
.delete-form p { margin: 0; }
.delete-question { font-size: 15px; line-height: 1.6; }
.delete-question strong { color: var(--ink); }
.delete-warning { display: flex; align-items: flex-start; gap: 10px; padding: 12px; border-radius: var(--radius); background: var(--cinnabar-w); color: var(--cinnabar); line-height: 1.55; }
.delete-warning .el-icon { flex: none; margin-top: 2px; font-size: 16px; }
.delete-warning p { margin-top: 4px; }
.delete-verification { display: grid; gap: 7px; }
.delete-verification label { color: var(--ink); font-weight: 600; }
.captcha-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; }
.captcha-row input { min-width: 0; min-height: 44px; padding: 8px 10px; border: 1px solid var(--rule-2); border-radius: var(--radius); background: var(--paper); color: var(--ink); }
.delete-error { color: var(--cinnabar); }
.delete-actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; }
.captcha-row .btn, .delete-actions .btn { min-height: 44px; justify-content: center; padding: 8px 12px; border-radius: var(--radius); white-space: nowrap; }
.captcha-row .btn.quiet, .delete-actions .btn.quiet { border: 1px solid var(--rule-2); background: var(--paper); color: var(--ink-2); }
.captcha-row .btn.quiet:hover:not(:disabled), .delete-actions .btn.quiet:hover:not(:disabled) { border-color: var(--ink-3); }
.delete-actions .btn { min-width: 76px; }
.delete-actions .btn.delete-confirm { min-width: 112px; border-color: var(--cinnabar); background: var(--cinnabar); color: #fff; }
</style>
