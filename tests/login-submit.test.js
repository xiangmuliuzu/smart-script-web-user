import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import { computed, ref, reactive } from 'vue'

test('a second submit during async validation cannot issue another login', async () => {
  const source = await readFile(new URL('../src/views/Login.vue', import.meta.url), 'utf8')
  const setup = source.split('<script setup>')[1].split('</script>')[0].replace(/^import .*$/gm, '')
  let release
  const validation = new Promise(resolve => { release = resolve })
  let requests = 0
  const context = { computed, ref, reactive, onMounted() {},
    portal: { rememberKey: 'test-only' }, localStorage: { getItem() {}, removeItem() {} },
    useRoute: () => ({ query: {} }), useRouter: () => ({ replace: async () => {} }),
    login: async () => { requests++ }, safeRedirect: () => '/session',
    getCaptcha: async () => ({ captchaEnabled: false }), ElMessage: { info() {} }
  }
  runInNewContext(setup + '\nglobalThis.page = { submit, formRef, form, captchaReady, loading }', context)
  const page = context.page
  page.formRef.value = { validate: () => validation }
  page.captchaReady.value = true
  page.form.code = '1234'
  const first = page.submit()
  const second = page.submit()
  release(true)
  await Promise.all([first, second])
  assert.equal(requests, 1)
  assert.equal(page.loading.value, false)
})

test('registration session is stored and navigates straight into the portal', async () => {
  const source = await readFile(new URL('../src/views/Login.vue', import.meta.url), 'utf8')
  const setup = source.split('<script setup>')[1].split('</script>')[0].replace(/^import .*$/gm, '')
  const storage = new Map()
  const navigations = []
  const context = { computed, ref, reactive, onMounted() {},
    portal: { rememberKey: 'test-only-remember', tokenKey: 'test-only-token' },
    localStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, String(value)), removeItem: key => storage.delete(key) },
    useRoute: () => ({ query: {} }), useRouter: () => ({ replace: async target => { navigations.push(target) } }),
    login: async () => {}, getCaptcha: async () => ({ captchaEnabled: false }), ElMessage: { info() {} },
    safeRedirect: raw => raw || '/session',
    assertUser: user => {
      if (!user?.userId || !['01', '02', '03'].includes(user.userType)) throw new Error('请使用普通用户账号登录，管理员请前往运维管理端')
      return user
    }
  }
  runInNewContext(setup + '\nglobalThis.page = { onRegistered, mode, error }', context)
  const page = context.page
  page.mode.value = 'register'
  await page.onRegistered({ token: 'tok-issued', user: { userId: 7, userType: '01' } })
  assert.equal(storage.get('test-only-token'), 'tok-issued')
  assert.deepEqual(navigations, ['/session'])
  assert.equal(page.error.value, '')

  storage.clear()
  page.mode.value = 'register'
  await page.onRegistered({ token: 'tok-issued', user: { userId: 0, userType: '01' } })
  assert.equal(storage.size, 0)
  assert.equal(page.mode.value, 'login')
  assert.match(page.error.value, /普通用户账号/)

  page.mode.value = 'register'
  await page.onRegistered({ user: { userId: 7, userType: '01' } })
  assert.equal(storage.size, 0)
  assert.equal(page.mode.value, 'login')
  assert.equal(page.error.value, '登录失败，请稍后重试')
})
