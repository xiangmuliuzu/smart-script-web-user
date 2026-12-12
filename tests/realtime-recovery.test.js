import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

function setup() {
  const connections = []
  const timers = new Map()
  const schedule = (fn, ms) => { timers.set(fn, ms); return fn }
  const context = {
    getToken: () => 'test', window: { location: { protocol: 'https:', host: 'test' } },
    setTimeout: schedule, setInterval: schedule,
    clearTimeout: fn => timers.delete(fn), clearInterval: fn => timers.delete(fn),
    WebSocket: class {
      static OPEN = 1
      readyState = 1
      constructor() { connections.push(this) }
      send() {}
      close() { this.readyState = 3 }
    }
  }
  const source = readFileSync(new URL('../src/utils/realtime-socket.js', import.meta.url), 'utf8')
    .replace(/^import .*$/m, '').replaceAll('export function ', 'function ')
  runInNewContext(source, context)
  context.connectRealtime()
  connections[0].onopen()
  return { context, connections, timers }
}

test('silent connection times out even when another heartbeat is due', () => {
  const { context, connections, timers } = setup()
  let catchups = 0
  context.onRealtime('reconnect', () => catchups++)
  const [heartbeat] = timers.keys()
  heartbeat()
  const deadline = [...timers.keys()][1]
  heartbeat()
  assert.equal(timers.get(deadline), 35000)
  deadline()
  assert.equal(context.isRealtimeConnected(), false)
  const [retry] = timers.keys()
  retry()
  connections[1].onopen()
  assert.equal(catchups, 1)
  connections[0].onclose({ code: 1006 })
  connections[0].onerror()
  assert.equal(context.isRealtimeConnected(), true)
})

test('pong clears deadline and a retired socket cannot deliver notifications', () => {
  const { context, connections, timers } = setup()
  const [heartbeat] = timers.keys()
  heartbeat()
  connections[0].onmessage({ data: '{"type":"pong"}' })
  assert.equal(timers.size, 1)
  context.disconnectRealtime()
  assert.equal(timers.size, 0)
  let notifications = 0
  context.onRealtime('notification', () => notifications++)
  context.connectRealtime()
  connections[1].onopen()
  connections[0].onmessage({ data: '{"type":"notification"}' })
  assert.equal(notifications, 0)
  connections[1].onclose({ code: 1008 })
  assert.equal(timers.size, 0)
})
