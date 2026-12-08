import { log } from '../../../utils'
import { approveSkillHandler as persistSkillApproval, getSkillApprovalStatus } from '../skillApproval'
import { SkillsManager } from './manager'
import { getUserSkillsPath } from './paths'

export { compareVersions } from './helpers'

const skillsManager = new SkillsManager()

export async function initSkills() {
  await skillsManager.loadSkills()
  return skillsManager
}

export function getSkillsManager() {
  return skillsManager
}

export function getSkills() {
  return skillsManager.getSkills()
}

export function getSkill(name) {
  return skillsManager.getSkill(name)
}

export async function executeSkill(name, params, runtime: any = {}) {
  return await skillsManager.executeSkill(name, params, runtime)
}

export function getSkillToolDefinitions() {
  return skillsManager.getToolDefinitions()
}

export async function installSkill(skillPath, options: any = {}) {
  return await skillsManager.installSkill(skillPath, options)
}

export function exportSkillBundle(name) {
  return skillsManager.exportSkillBundle(name)
}

export async function importSkillBundle(payload) {
  return await skillsManager.importSkillBundle(payload)
}

export async function uninstallSkill(name) {
  return await skillsManager.uninstallSkill(name)
}

export async function getMarketSkills(_options: any = {}) {
  return await skillsManager.getMarketSkills()
}

export async function installMarketSkill(name) {
  return await skillsManager.installMarketSkill(name)
}

export function getUserSkillsDirectory() {
  return getUserSkillsPath()
}

export function getSkillApproval(name) {
  const skill = skillsManager.getSkill(name)
  if (!skill) return { required: false, approved: false, error: `Skill ${name} 不存在` }
  return getSkillApprovalStatus(skill)
}

export async function approveSkillHandler(name) {
  const skill = skillsManager.getSkill(name)
  if (!skill?.handlerPath) {
    return { success: false, error: `Skill ${name} 没有可执行脚本` }
  }
  const status = getSkillApprovalStatus(skill)
  if (!status.hash) return { success: false, error: `Skill ${name} 的脚本文件无法读取` }
  await persistSkillApproval(name, status.hash)
  log.info(`授权 Skill 脚本: ${name}`)
  return { success: true, name, hash: status.hash }
}
