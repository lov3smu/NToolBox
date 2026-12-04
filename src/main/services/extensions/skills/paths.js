import path from 'path'
import fs from 'fs'
import { app } from 'electron'
import { isPathWithinBase } from '../../../utils/sanitize'
import { getBuiltinHandler } from '../../../skills/builtin/registry.js'

export const REMOTE_MARKET_TTL = 5 * 60 * 1000
export const REMOTE_MARKET_LIMIT = 60
export const SKILL_EXECUTION_TIMEOUT = 2 * 60 * 1000

// 打包后主进程位于 out/main（skills 复制到 out/skills），测试直接运行源码（src/main/skills）。
const IN_SKILLS_MODULE_DIR = path.basename(__dirname) === 'skills'

function resolveSkillsDirectory(name) {
  const candidates = [path.join(__dirname, '../skills', name), path.join(__dirname, '../../skills', name)]
  // 拆分到 extensions/skills/ 后源码运行（含测试）时 __dirname 多一层，追加源码目录候选
  if (IN_SKILLS_MODULE_DIR) candidates.push(path.join(__dirname, '../../../skills', name))
  return candidates.find((candidate) => fs.existsSync(candidate)) || candidates[0]
}

export const BUILTIN_SKILLS_PATH = resolveSkillsDirectory('builtin')
export const MARKET_SKILLS_PATH = resolveSkillsDirectory('market')

export function resolveBuiltinHandler(skill) {
  return skill?.type === 'builtin' ? getBuiltinHandler(skill.path) : null
}

// handler / promptTemplate 只能指向技能目录内的文件，防止 ../ 逃逸读取任意文件或加载任意脚本
export function resolveSkillFile(skillPath, relative) {
  if (typeof relative !== 'string' || !relative.trim()) return null
  const resolved = path.resolve(skillPath, relative)
  return isPathWithinBase(resolved, skillPath) ? resolved : null
}

export function getUserSkillsPath() {
  return path.join(app.getPath('userData'), 'skills')
}
