import { executeSkill } from '../extensions/skills'
import { isToolPreviewable } from '../../../shared/toolMetadata'

export async function buildToolPreview(name, args, runtime: any = {}) {
  if (!isToolPreviewable(name)) return null
  try {
    const result = await executeSkill(name, args, { ...runtime, dryRun: true })
    if (result && result.success && result.preview) return result.preview
    return null
  } catch {
    return null
  }
}
