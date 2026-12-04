import path from 'path'
import fs from 'fs'
import { log } from '../../../utils'
import { BUILTIN_SKILLS_PATH, getUserSkillsPath, resolveSkillFile } from './paths.js'

export const loadingMethods = {
  async loadSkills() {
    if (this.loaded) return

    log.debug('开始加载 Skills')
    await this._loadBuiltinSkills()
    await this._loadUserSkills()

    this.loaded = true
    log.info(`Skills 加载完成，共 ${this.skills.size} 个`)
  },

  async _loadBuiltinSkills() {
    try {
      if (!fs.existsSync(BUILTIN_SKILLS_PATH)) {
        log.warn('内置 Skills 目录不存在')
        return
      }

      const dirs = await fs.promises.readdir(BUILTIN_SKILLS_PATH)

      for (const dir of dirs) {
        const skillPath = path.join(BUILTIN_SKILLS_PATH, dir)
        if (fs.statSync(skillPath).isDirectory()) {
          await this._loadSkill(skillPath, 'builtin')
        }
      }
    } catch (error) {
      log.error('加载内置 Skills 失败:', error)
    }
  },

  async _loadUserSkills() {
    try {
      const userSkillsPath = getUserSkillsPath()
      if (!fs.existsSync(userSkillsPath)) {
        await fs.promises.mkdir(userSkillsPath, { recursive: true })
        return
      }

      const dirs = await fs.promises.readdir(userSkillsPath)

      for (const dir of dirs) {
        const skillPath = path.join(userSkillsPath, dir)
        if (fs.statSync(skillPath).isDirectory()) {
          await this._loadSkill(skillPath, 'user')
        }
      }
    } catch (error) {
      log.error('加载用户 Skills 失败:', error)
    }
  },

  async _loadSkill(skillPath, type) {
    const skillJsonPath = path.join(skillPath, 'skill.json')

    if (!fs.existsSync(skillJsonPath)) {
      log.warn(`Skill ${skillPath} 缺少 skill.json`)
      return
    }

    try {
      const content = await fs.promises.readFile(skillJsonPath, 'utf8')
      const skillDef = JSON.parse(content)

      if (!skillDef.name || !skillDef.description) {
        log.warn(`Skill ${skillPath} 缺少必要字段`)
        return
      }

      if (!/^[a-z0-9][a-z0-9-]*$/.test(skillDef.name)) {
        log.warn(`Skill ${skillPath} 的 name 无效：仅允许小写字母、数字和连字符`)
        return
      }

      const existing = this.skills.get(skillDef.name)
      if (existing) {
        if (existing.type === 'builtin') {
          log.warn(`跳过 ${type} Skill ${skillDef.name}：内置技能不可被覆盖`)
          return
        }
        if (type === 'user') {
          log.warn(`跳过重复的用户 Skill：${skillDef.name}`)
          return
        }
      }

      skillDef.type = type
      skillDef.path = skillPath

      if (skillDef.handler) {
        const handlerPath = resolveSkillFile(skillPath, skillDef.handler)
        if (!handlerPath) {
          log.warn(`Skill ${skillDef.name} 的 handler 路径超出技能目录，已忽略`)
        } else if (fs.existsSync(handlerPath)) {
          skillDef.handlerPath = handlerPath
        }
      }

      if (skillDef.promptTemplate) {
        const promptPath = resolveSkillFile(skillPath, skillDef.promptTemplate)
        if (!promptPath) {
          log.warn(`Skill ${skillDef.name} 的 promptTemplate 路径超出技能目录，已忽略`)
        } else if (fs.existsSync(promptPath)) {
          skillDef.promptContent = await fs.promises.readFile(promptPath, 'utf8')
        }
      }

      this.skills.set(skillDef.name, skillDef)
      log.info(`加载 Skill: ${skillDef.name} (${type})`)
    } catch (error) {
      log.error(`加载 Skill ${skillPath} 失败:`, error)
    }
  }
}
