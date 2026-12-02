export function createOrderFirstPage(fetchPage, readSession) {
  let snapshot
  let pending

  function matches(page, params, session) {
    return session && page?.session === session
      && page.role === params.role && page.pageSize === params.pageSize
  }

  function peek(params) {
    return matches(snapshot, params, readSession()) && snapshot.expiresAt > Date.now()
      ? snapshot.data : null
  }

  function load(params, reusePending = false) {
    const session = readSession()
    if (reusePending && matches(pending, params, session)) return pending.result
    const { role, pageSize } = params
    const request = { session, role, pageSize }
    pending = request
    request.result = fetchPage(params).then(data => {
      if (session !== readSession()) return null
      if (pending === request && session) {
        snapshot = { session, role, pageSize, data, expiresAt: Date.now() + 60_000 }
      }
      return data
    }).finally(() => {
      if (pending === request) pending = undefined
    })
    return request.result
  }

  function warm(params) {
    if (readSession() && !peek(params)) load(params, true).catch(() => {})
  }

  function clear() {
    snapshot = undefined
    pending = undefined
  }

  return { peek, load, warm, clear }
}
