import path from 'path'
import fs from 'fs'
import { log } from '../../../utils'
import { t } from '../../i18n.js'
import { isPathWithinBase } from '../../../utils/sanitize'
import { revokeSkillApproval } from '../skillApproval.js'
import { getUserSkillsPath } from './paths.js'

export const lifecycleMethods = {
  async installSkill(skillPath, { overwrite = false } = {}) {
    try {
      if (!skillPath || !fs.existsSync(skillPath)) {
        return { success: false, error: 'Skill 路径不存在' }
      }

      const skillJsonPath = path.join(skillPath, 'skill.json')
      if (!fs.existsSync(skillJsonPath)) {
        return { success: false, error: t('缺少 skill.json 定义文件') }
      }

      const content = await fs.promises.readFile(skillJsonPath, 'utf8')
      const skillDef = JSON.parse(content)

      if (!skillDef.name || !/^[a-z0-9][a-z0-9-]*$/.test(skillDef.name)) {
        return { success: false, error: 'skill.json 的 name 字段无效（仅允许小写字母、数字和连字符）' }
      }

      const existing = this.skills.get(skillDef.name)
      if (existing?.type === 'builtin') {
        return { success: false, error: `内置技能 ${skillDef.name} 不能覆盖` }
      }
      if (existing && !overwrite) {
        return { success: false, error: `Skill ${skillDef.name} 已存在` }
      }

      const targetPath = path.join(getUserSkillsPath(), skillDef.name)

      if (existing && !isPathWithinBase(existing.path, getUserSkillsPath())) {
        return { success: false, error: t('扩展目录无效，已拒绝覆盖') }
      }

      // 先完整复制到临时目录再换入，避免覆盖中途失败导致技能目录残缺
      await fs.promises.mkdir(getUserSkillsPath(), { recursive: true })
      const tempPath = path.join(getUserSkillsPath(), `.install-${skillDef.name}-${Date.now()}`)
      try {
        await this._copyDir(skillPath, tempPath)
        if (existing) {
          await this._removeDir(existing.path)
          this.skills.delete(skillDef.name)
        } else if (fs.existsSync(targetPath)) {
          await this._removeDir(targetPath)
        }
        await fs.promises.rename(tempPath, targetPath)
        await this._loadSkill(targetPath, 'user')
      } catch (error) {
        if (fs.existsSync(tempPath)) await this._removeDir(tempPath).catch(() => {})
        throw error
      }

      log.info(`安装 Skill: ${skillDef.name}`)
      return { success: true, name: skillDef.name, version: skillDef.version }
    } catch (error) {
      log.error('安装 Skill 失败:', error)
      return { success: false, error: error.message }
    }
  },

  async uninstallSkill(name) {
    const skill = this.skills.get(name)

    if (!skill) {
      return { success: false, error: `Skill ${name} 不存在` }
    }

    if (skill.type === 'builtin') {
      return { success: false, error: '内置 Skill 不能卸载' }
    }

    if (!isPathWithinBase(skill.path, getUserSkillsPath())) {
      return { success: false, error: t('Skill 目录不在用户扩展目录内，已拒绝删除') }
    }

    try {
      if (fs.existsSync(skill.path)) {
        await this._removeDir(skill.path)
      }

      this.skills.delete(name)
      await revokeSkillApproval(name).catch(() => {})
      log.info(`卸载 Skill: ${name}`)
      return { success: true }
    } catch (error) {
      log.error('卸载 Skill 失败:', error)
      return { success: false, error: error.message }
    }
  },

  exportSkillBundle(name) {
    const skill = this.skills.get(name)
    if (!skill) return { success: false, error: `Skill ${name} 不存在` }

    let handler = ''
    if (skill.handlerPath && isPathWithinBase(skill.handlerPath, skill.path) && fs.existsSync(skill.handlerPath)) {
      handler = fs.readFileSync(skill.handlerPath, 'utf8')
    }

    const definition = {}
    for (const key of [
      'name',
      'version',
      'description',
      'author',
      'category',
      'tags',
      'icon',
      'parameters',
      'examples',
      'promptTemplate',
      'handler',
      'changelog'
    ]) {
      if (skill[key] !== undefined) definition[key] = skill[key]
    }

    const bundle = {
      format: 'ntoolbox-skill',
      formatVersion: 1,
      exportedAt: new Date().toISOString(),
      skill: definition,
      prompt: skill.promptContent || '',
      handler
    }

    return {
      success: true,
      name: skill.name,
      content: JSON.stringify(bundle, null, 2),
      fileName: `${skill.name}-${skill.version || '1.0.0'}.skill.json`
    }
  },

  async importSkillBundle(payload) {
    try {
      const bundle = typeof payload === 'string' ? JSON.parse(payload) : payload
      if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) {
        return { success: false, error: t('技能包内容不是有效对象') }
      }
      if (bundle.format !== 'ntoolbox-skill') {
        return { success: false, error: t('不是有效的 NToolBox 技能包') }
      }

      const rawDefinition = bundle.skill
      if (!rawDefinition || typeof rawDefinition !== 'object' || Array.isArray(rawDefinition)) {
        return { success: false, error: t('技能包缺少 skill 定义') }
      }
      if (!/^[a-z0-9][a-z0-9-]*$/.test(rawDefinition.name || '')) {
        return { success: false, error: '技能包中的 name 无效（仅允许小写字母、数字和连字符）' }
      }
      if (typeof rawDefinition.description !== 'string' || !rawDefinition.description.trim()) {
        return { success: false, error: '技能包缺少 description' }
      }

      const name = rawDefinition.name
      const existing = this.skills.get(name)
      if (existing?.type === 'builtin') {
        return { success: false, error: `内置技能 ${name} 不能被技能包覆盖` }
      }

      const version =
        typeof rawDefinition.version === 'string' && rawDefinition.version.trim()
          ? rawDefinition.version.trim()
          : '1.0.0'
      const definition = { ...rawDefinition, name, version, description: rawDefinition.description.trim() }
      const prompt = typeof bundle.prompt === 'string' ? bundle.prompt.trim() : ''
      const handler = typeof bundle.handler === 'string' ? bundle.handler : ''
      const promptFile = path.basename(
        typeof definition.promptTemplate === 'string' && definition.promptTemplate
          ? definition.promptTemplate
          : 'prompt.txt'
      )
      const handlerFile = path.basename(
        typeof definition.handler === 'string' && definition.handler ? definition.handler : 'handler.js'
      )
      if (!prompt && !handler) {
        return { success: false, error: t('技能包既没有 Prompt 也没有 handler 脚本') }
      }

      const userSkillsPath = getUserSkillsPath()
      const targetPath = path.join(userSkillsPath, name)
      if (!isPathWithinBase(targetPath, userSkillsPath)) {
        return { success: false, error: t('扩展目录无效，已拒绝导入') }
      }
      if (existing && !isPathWithinBase(existing.path, userSkillsPath)) {
        return { success: false, error: t('已安装扩展目录异常，已拒绝覆盖') }
      }

      await fs.promises.mkdir(userSkillsPath, { recursive: true })
      const tempPath = path.join(userSkillsPath, `.import-${name}-${Date.now()}`)

      try {
        await fs.promises.mkdir(tempPath, { recursive: true })
        if (handler) definition.handler = handlerFile
        if (prompt) definition.promptTemplate = promptFile
        await fs.promises.writeFile(path.join(tempPath, 'skill.json'), JSON.stringify(definition, null, 2), 'utf8')
        if (prompt) await fs.promises.writeFile(path.join(tempPath, promptFile), prompt, 'utf8')
        if (handler) await fs.promises.writeFile(path.join(tempPath, handlerFile), handler, 'utf8')

        if (existing) {
          await this._removeDir(existing.path)
          this.skills.delete(name)
        } else if (fs.existsSync(targetPath)) {
          await this._removeDir(targetPath)
        }

        await fs.promises.rename(tempPath, targetPath)
        await this._loadSkill(targetPath, 'user')
      } catch (error) {
        if (fs.existsSync(tempPath)) await this._removeDir(tempPath).catch(() => {})
        throw error
      }

      log.info(`导入 Skill: ${name}@${version}`)
      return { success: true, name, version, updated: Boolean(existing) }
    } catch (error) {
      log.error('导入 Skill 失败:', error)
      return { success: false, error: error.message }
    }
  }
}
