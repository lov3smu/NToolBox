import { appearanceBackgroundGet } from '@/api'
import { applyBackgroundImage } from './theme'

let objectUrl = ''
let loadedName = ''

function setFromResult(result) {
  if (objectUrl) URL.revokeObjectURL(objectUrl)
  objectUrl = ''

  if (result?.success && result.data) {
    objectUrl = URL.createObjectURL(new Blob([result.data], { type: result.mime || 'image/png' }))
    applyBackgroundImage(objectUrl)
  } else {
    applyBackgroundImage('')
  }
  return objectUrl
}

export async function syncBackgroundImage(fileName) {
  const name = typeof fileName === 'string' ? fileName : ''
  if (!name) {
    loadedName = ''
    return setFromResult(null)
  }
  if (name === loadedName && objectUrl) return objectUrl

  const result = await appearanceBackgroundGet()
  if (!result?.success) {
    loadedName = ''
    return setFromResult(null)
  }
  loadedName = name
  return setFromResult(result)
}

export function applySelectedBackground(result) {
  if (!result?.success) return ''
  loadedName = result.fileName || 'background'
  return setFromResult(result)
}

export function clearBackgroundImage() {
  loadedName = ''
  return setFromResult(null)
}
