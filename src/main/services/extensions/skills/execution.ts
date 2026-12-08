// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import { pathToFileURL } from 'url'
import { log } from '../../../utils'
import { t } from '../../i18n'
import { isPathWithinBase } from '../../../utils/sanitize'
import { getConfig } from '../../config'
import { getProvider, resolveProviderRuntimeConfig } from '../../ai/index'
import {
  generateDictionarySql,
  generateDictionarySqlBatch,
  generateFunctionGroupSql
} from '../../templates/sqlGenerator'
import * as database from '../../database/index'
import { generateSQLFile } from '../../templates/sqlScriptFile'
import { getEmailTemplate, listEmailTemplates } from '../../templates/emailTemplates'
import { generateSqlTemplate, listSqlTemplates } from '../../templates/sqlTemplates'
import { learnSqlTemplate, inferSqlTemplateValues } from '../../templates/sqlLearning'
import { normalizeSkillParams, renderPromptTemplate } from '../skillSchema'
import { callMcpTool, isMcpToolName } from '../mcp'
import { normalizeDisabledSkills } from '../../../../shared/skillOverrides'
import { getSkillApprovalStatus } from '../skillApproval'
import { runSkillInSandbox } from '../skillSandbox'
import { SKILL_EXECUTION_TIMEOUT, resolveBuiltinHandler } from './paths'
import { withTimeout } from './helpers'

export const executionMethods = {
  async executeSkill(name, params, runtime = {}) {
    if (isMcpToolName(name)) {
      const args = params && typeof params === 'object' ? params : {}
      return await callMcpTool(name, args)
    }

    const skill = this.skills.get(name)

    if (!skill) {
      return { success: false, error: `Skill ${name} 不存在` }
    }

    if (normalizeDisabledSkills(getConfig().extensions.disabled_skills).includes(name)) {
      return { success: false, error: `Skill ${name} 已停用，请先在扩展管理中启用` }
    }

    const approval = getSkillApprovalStatus(skill)
    if (approval.required && !approval.approved) {
      return {
        success: false,
        needsApproval: true,
        error: `Skill ${name} 包含可执行脚本，尚未授权。请在扩展管理中授权后重试`
      }
    }

    const validation = normalizeSkillParams(skill.parameters, params)
    if (validation.error) {
      log.warn(`Skill ${name} 参数校验失败: ${validation.error}`)
      return { success: false, error: validation.error }
    }

    const normalizedParams = validation.params
    log.debug(`执行 Skill: ${name}`)

    try {
      let execution
      if (skill.handlerPath || resolveBuiltinHandler(skill)) {
        execution = this._executeHandler(skill, normalizedParams, runtime)
      } else if (skill.promptContent) {
        execution = this._executePrompt(skill, normalizedParams, runtime)
      } else {
        return { success: false, error: `Skill ${name} 没有有效的执行方式` }
      }

      return await withTimeout(
        execution,
        SKILL_EXECUTION_TIMEOUT,
        `Skill ${name} 执行超时（${SKILL_EXECUTION_TIMEOUT / 1000} 秒）`
      )
    } catch (error) {
      log.error(`执行 Skill ${name} 失败:`, error)
      return { success: false, error: error.message }
    }
  },

  async _executeHandler(skill, params, runtime = {}) {
    try {
      const config = getConfig()
      const builtinHandler = resolveBuiltinHandler(skill)
      if (
        !builtinHandler &&
        skill.handlerPath &&
        skill.sandbox !== 'inline' &&
        process.env.NTB_SKILL_SANDBOX !== 'off'
      ) {
        const sandbox = await runSkillInSandbox({
          skill,
          params,
          runtime: { ...runtime, config },
          timeoutMs: SKILL_EXECUTION_TIMEOUT
        })
        if (sandbox.supported) {
          return sandbox.success ? sandbox.result : { success: false, error: sandbox.error }
        }
        // 失败关闭：沙箱不可用时不再回退内联执行，除非技能显式声明 sandbox: "inline"
        log.warn(`Skill ${skill.name} 无法在沙箱中运行（${sandbox.reason || 'unsupported'}），已拒绝执行`)
        return {
          success: false,
          error: t(
            'Skill {p0} 无法在受限沙箱中运行（{p1}），已拒绝执行。如需允许内联执行，请在 skill.json 中设置 "sandbox": "inline"。',
            { p0: skill.name, p1: sandbox.reason || 'unsupported' }
          )
        }
      }

      let handler = builtinHandler
      if (!handler && skill.handlerPath) {
        const version = getSkillApprovalStatus(skill).hash.slice(0, 16)
        const handlerModule = await import(`${pathToFileURL(skill.handlerPath).href}?v=${version}`)
        handler = handlerModule.default || handlerModule.handler
      }

      if (!handler || typeof handler !== 'function') {
        return { success: false, error: t('Handler 不是有效的函数') }
      }

      const context = {
        config,
        log,
        skill,
        database,
        getConfig,
        isPathWithinBase,
        workspacePath: typeof runtime.workspacePath === 'string' ? runtime.workspacePath : '',
        providerType: typeof runtime.providerType === 'string' ? runtime.providerType : '',
        model: typeof runtime.model === 'string' ? runtime.model : '',
        listToolDefinitions: () => this.getToolDefinitions(),
        toolLoadingMode: typeof runtime.toolLoadingMode === 'string' ? runtime.toolLoadingMode : '',
        getActiveTools: typeof runtime.getActiveTools === 'function' ? runtime.getActiveTools : undefined,
        activateTools: typeof runtime.activateTools === 'function' ? runtime.activateTools : undefined,
        runChat: typeof runtime.runChat === 'function' ? runtime.runChat : undefined,
        dryRun: runtime.dryRun === true,
        fileMap: runtime.fileMap && runtime.fileMap.files instanceof Map ? runtime.fileMap : null,
        snapshots: runtime.snapshots && typeof runtime.snapshots.record === 'function' ? runtime.snapshots : null,
        generateSQLFile,
        sqlTemplatesList: listSqlTemplates,
        emailTemplatesList: listEmailTemplates,
        emailTemplateGet: getEmailTemplate,
        sqlTemplateGenerate: generateSqlTemplate,
        sqlTemplateLearn: learnSqlTemplate,
        sqlTemplateInfer: inferSqlTemplateValues,
        t,
        executeDictionarySql: (params) => {
          if (params.dict_list) return generateDictionarySqlBatch(params)
          return generateDictionarySql(params)
        },
        executeFunctionGroupSql: generateFunctionGroupSql
      }

      const result = await handler(params, context)

      if (result && typeof result === 'object') {
        return result
      }

      return { success: true, content: String(result) }
    } catch (error) {
      log.error(`Handler 执行失败:`, error)
      return { success: false, error: error.message }
    }
  },

  async _executePrompt(skill, params, runtime = {}) {
    const rendered = renderPromptTemplate(skill.promptContent, params)
    if (rendered.error) {
      return { success: false, error: rendered.error }
    }

    let provider = runtime.provider
    let model = runtime.model

    if (!provider) {
      const config = getConfig()
      const providerType = config.ai?.provider || 'bailian'
      const providerConfig = resolveProviderRuntimeConfig(providerType, config)
      provider = getProvider(providerType, providerConfig)

      if (!provider) {
        return { success: false, error: `未知的 AI Provider: ${providerType}` }
      }
    }

    const validation = provider.validateConfig()
    if (!validation.valid) {
      return { success: false, error: `${provider.name} ${validation.error}` }
    }

    model = model || provider.getDefaultModel()
    const messages = [{ role: 'user', content: rendered.content }]

    const result = await provider.chat(messages, [], { model })

    if (!result.success) {
      return { success: false, error: result.error || t('AI 调用失败') }
    }

    return {
      success: true,
      content: result.content,
      metadata: { provider: provider.name, model }
    }
  }
}
