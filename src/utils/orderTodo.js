export const orderStatusLabel = status => ({ confirmed: '待签署', paying: '付款中', escrow_pending: '已托管', delivering: '交割中', completed: '已完成', cancelled: '已取消', refunded: '已退款' })[status] || status
export const orderSteps = ['待签署', '付款中', '交割中', '已完成']
export const orderStepIndex = status => ({ confirmed: 0, paying: 1, escrow_pending: 1, delivering: 2, completed: 3 })[status] ?? -1

export function loadTodoOrderPage(api, role, { pageNum = 1, pageSize = 10 } = {}) {
  return api.listOrders({ role, todoOnly: true, pageNum, pageSize })
}
