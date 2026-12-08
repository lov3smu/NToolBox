const EMPTY_DIALOG = {
  visible: false,
  prompt: false,
  type: 'info',
  title: '',
  message: '',
  inputValue: '',
  resolve: null
}

export function createMessages(state) {
  const { messageDialog } = state
  const queue: any[] = []

  function showNext() {
    const next = queue.shift()
    messageDialog.value = next ? { ...next, visible: true } : { ...EMPTY_DIALOG }
  }

  function enqueue(dialog) {
    return new Promise((resolve) => {
      queue.push({ ...dialog, resolve })
      if (!messageDialog.value.visible) showNext()
    })
  }

  function settle(value) {
    const resolve = messageDialog.value.resolve
    if (typeof resolve === 'function') resolve(value)
    showNext()
  }

  function showPrompt(title, defaultValue = '') {
    return enqueue({ prompt: true, type: 'confirm', title, message: '', inputValue: defaultValue })
  }

  function showMessage(message, type = 'info', title = '') {
    return enqueue({ prompt: false, type, title, message, inputValue: '' })
  }

  function showConfirm(message, title = '') {
    return enqueue({ prompt: false, type: 'confirm', title, message, inputValue: '' })
  }

  function onMessageConfirm() {
    settle(messageDialog.value.prompt ? messageDialog.value.inputValue : true)
  }

  function onMessageCancel() {
    settle(messageDialog.value.prompt ? null : false)
  }

  return { showPrompt, showMessage, showConfirm, onMessageConfirm, onMessageCancel }
}
