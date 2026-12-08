import path from 'path'
import { isPathWithinBase } from '../utils/sanitize'

const MAX_GRANTED_ROOTS = 32
const grantedRoots = new Set<any>()

// 记录用户显式选择/拖入的图片目录，供图片浏览器与图床上传共享
export function grantImageRoot(dirPath) {
  if (typeof dirPath !== 'string' || !dirPath.trim()) return
  grantedRoots.add(path.resolve(dirPath))
  while (grantedRoots.size > MAX_GRANTED_ROOTS) {
    grantedRoots.delete(grantedRoots.values().next().value)
  }
}

export function grantImagePath(filePath) {
  if (typeof filePath !== 'string' || !filePath.trim()) return
  grantImageRoot(path.dirname(path.resolve(filePath)))
}

export function isImagePathGranted(targetPath) {
  if (typeof targetPath !== 'string' || !targetPath.trim()) return false
  for (const root of grantedRoots) {
    if (isPathWithinBase(targetPath, root)) return true
  }
  return false
}

export function resetImageGrants() {
  grantedRoots.clear()
}
