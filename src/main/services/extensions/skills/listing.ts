// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import { getConfig } from '../../config'
import { normalizeDisabledSkills, normalizeSkillOverrides } from '../../../../shared/skillOverrides'
import { getSkillApprovalStatus } from '../skillApproval'
import { getMcpSkill, getMcpToolDefinitions, isMcpToolName } from '../mcp'
import { resolveBuiltinHandler } from './paths'

export const listingMethods = {
  getSkills() {
    const config = getConfig()
    const disabled = new Set(normalizeDisabledSkills(config.extensions?.disabled_skills))
    const overrides = normalizeSkillOverrides(config.extensions?.skill_overrides)

    return Array.from(this.skills.values()).map((skill) => {
      const override = overrides[skill.name]
      const approval = getSkillApprovalStatus(skill)
      return {
        name: skill.name,
        version: skill.version,
        description: override?.description || skill.description,
        baseDescription: skill.description,
        author: skill.author,
        type: skill.type,
        builtin: skill.type === 'builtin',
        canUninstall: skill.type !== 'builtin',
        enabled: !disabled.has(skill.name),
        category: skill.category,
        tags: skill.tags || [],
        icon: skill.icon,
        parameters: skill.parameters,
        examples: skill.examples || [],
        path: skill.path,
        source: skill.source?.type || 'local',
        sourceUrl: skill.source?.url || '',
        hasHandler: Boolean(skill.handlerPath) || Boolean(resolveBuiltinHandler(skill)),
        hasPrompt: Boolean(skill.promptContent),
        sandbox: skill.type === 'builtin' || skill.sandbox === 'inline' ? 'inline' : 'process',
        approvalRequired: approval.required,
        handlerApproved: approval.approved
      }
    })
  },

  getSkill(name) {
    return this.skills.get(name) || (isMcpToolName(name) ? getMcpSkill(name) : undefined)
  },

  getToolDefinitions() {
    const extensions = getConfig().extensions || {}
    const disabled = new Set(normalizeDisabledSkills(extensions.disabled_skills))
    const overrides = normalizeSkillOverrides(extensions.skill_overrides)
    const definitions = Array.from(this.skills.values())
      .filter((skill) => !disabled.has(skill.name))
      .map((skill) => ({
        type: 'function',
        function: {
          name: skill.name,
          description: overrides[skill.name]?.description || skill.description,
          parameters: skill.parameters
        }
      }))
    return [...definitions, ...getMcpToolDefinitions()]
  },

  getSkillCategories() {
    const categories = new Set<any>()
    for (const skill of this.skills.values()) {
      if (skill.category) {
        categories.add(skill.category)
      }
    }
    return Array.from(categories)
  },

  getSkillsByCategory(category) {
    return this.getSkills().filter((skill) => skill.category === category)
  },

  searchSkills(keyword) {
    const lowerKeyword = keyword.toLowerCase()
    return this.getSkills().filter(
      (skill) =>
        skill.name.toLowerCase().includes(lowerKeyword) ||
        skill.description.toLowerCase().includes(lowerKeyword) ||
        (skill.tags && skill.tags.some((tag) => tag.toLowerCase().includes(lowerKeyword)))
    )
  }
}
