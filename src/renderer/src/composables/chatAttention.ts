import { reactive } from 'vue'

const state = reactive({
  running: false,
  approvals: 0,
  unread: 0
})

export const chatAttention = state

export function syncChatAttention(patch) {
  if (typeof patch.running === 'boolean') state.running = patch.running
  if (Number.isFinite(patch.approvals)) state.approvals = Math.max(0, patch.approvals)
  if (Number.isFinite(patch.unread)) state.unread = Math.max(0, patch.unread)
}

export function useChatAttention() {
  return state
}
