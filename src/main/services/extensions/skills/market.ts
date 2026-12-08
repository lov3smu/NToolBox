// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import path from 'path'
import fs from 'fs'
import { log } from '../../../utils'
import { t } from '../../i18n'
import { isPathWithinBase } from '../../../utils/sanitize'
import { getConfig } from '../../config'
import { fetchClawHubMarket, fetchClawHubSkillDetail, normalizeSkillName, searchClawHubSkills } from '../clawhub'
import { getClawhubBase } from '../../../../shared/network'
import { MARKET_SKILLS_PATH, REMOTE_MARKET_LIMIT, REMOTE_MARKET_TTL, getUserSkillsPath } from './paths'
import { compareVersions } from './helpers'

export const marketMethods = {
  async _findMarketSkill(name) {
    if (!fs.existsSync(MARKET_SKILLS_PATH)) return null

    const entries = await fs.promises.readdir(MARKET_SKILLS_PATH, { withFileTypes: true })
    for (const entry of entries) {
      if (!entry.isDirectory()) continue

      const skillPath = path.join(MARKET_SKILLS_PATH, entry.name)
      const definitionPath = path.join(skillPath, 'skill.json')
      if (!fs.existsSync(definitionPath)) continue

      try {
        const definition = JSON.parse(await fs.promises.readFile(definitionPath, 'utf8'))
        if (definition.name === name) {
          return { path: skillPath, definition }
        }
      } catch (error) {
        log.warn(`读取市场 Skill ${entry.name} 失败:`, error.message)
      }
    }

    return null
  },

  async _readBundledMarketSkills() {
    if (!fs.existsSync(MARKET_SKILLS_PATH)) return []

    const marketSkills: any[] = []
    const entries = await fs.promises.readdir(MARKET_SKILLS_PATH, { withFileTypes: true })

    for (const entry of entries) {
      if (!entry.isDirectory()) continue

      const skillPath = path.join(MARKET_SKILLS_PATH, entry.name)
      const definitionPath = path.join(skillPath, 'skill.json')
      if (!fs.existsSync(definitionPath)) continue

      try {
        const definition = JSON.parse(await fs.promises.readFile(definitionPath, 'utf8'))
        if (!definition.name || !definition.description) continue

        marketSkills.push({
          name: definition.name,
          version: definition.version,
          description: definition.description,
          author: definition.author,
          category: definition.category,
          tags: definition.tags || [],
          icon: definition.icon,
          parameters: definition.parameters,
          examples: definition.examples || [],
          featured: Boolean(definition.featured),
          downloads: Number(definition.downloads) || 0,
          changelog: definition.changelog || '',
          source: 'bundled',
          sourceUrl: '',
          remote: false
        })
      } catch (error) {
        log.warn(`读取市场 Skill ${entry.name} 失败:`, error.message)
      }
    }

    return marketSkills
  },

  _decorateMarketSkill(skill) {
    const installed = this.skills.get(skill.name)
    let status = 'available'

    if (installed?.type === 'builtin') {
      status = 'builtin'
    } else if (installed) {
      status = skill.version && compareVersions(skill.version, installed.version) > 0 ? 'update' : 'installed'
    }

    return {
      ...skill,
      installed: Boolean(installed),
      installedVersion: installed?.version || '',
      installedType: installed?.type || '',
      installPath: installed?.path || path.join(getUserSkillsPath(), skill.name),
      status
    }
  },

  async _getRemoteMarket({ refresh = false } = {}) {
    const now = Date.now()

    if (!refresh && this.remoteMarketFetchedAt && now - this.remoteMarketFetchedAt < REMOTE_MARKET_TTL) {
      return {
        ok: !this.remoteMarketError,
        error: this.remoteMarketError,
        items: this.remoteMarket,
        fetchedAt: this.remoteMarketFetchedAt
      }
    }

    if (this.remoteMarketLoading) return this.remoteMarketLoading

    this.remoteMarketLoading = (async () => {
      try {
        const items = await fetchClawHubMarket({
          limit: REMOTE_MARKET_LIMIT,
          base: getClawhubBase(getConfig().network?.market_sources)
        })
        this.remoteMarket = items
        this.remoteMarketFetchedAt = Date.now()
        this.remoteMarketError = ''
        return { ok: true, error: '', items, fetchedAt: this.remoteMarketFetchedAt }
      } catch (error) {
        this.remoteMarketError = error.message
        log.warn('获取 ClawHub 扩展列表失败:', error.message)
        return {
          ok: false,
          error: error.message,
          items: this.remoteMarket,
          fetchedAt: this.remoteMarketFetchedAt
        }
      } finally {
        this.remoteMarketLoading = null
      }
    })()

    return this.remoteMarketLoading
  },

  async getMarketSkills({ refresh = false } = {}) {
    const bundled = await this._readBundledMarketSkills()
    const remote = await this._getRemoteMarket({ refresh })
    const merged = new Map<any, any>()

    for (const skill of bundled) merged.set(skill.name, skill)

    let remoteCount = 0
    for (const skill of remote.items) {
      if (merged.has(skill.name)) continue
      merged.set(skill.name, skill)
      remoteCount += 1
    }

    const items = Array.from(merged.values())
      .map((skill) => this._decorateMarketSkill(skill))
      .sort(
        (a, b) =>
          Number(b.featured) - Number(a.featured) ||
          (b.downloads || 0) - (a.downloads || 0) ||
          a.name.localeCompare(b.name)
      )

    return {
      items,
      sources: { bundled: bundled.length, clawhub: remoteCount },
      remote: { ok: remote.ok, error: remote.error, fetchedAt: remote.fetchedAt }
    }
  },

  _checkMarketInstall(name, version) {
    const installed = this.skills.get(name)

    if (installed?.type === 'builtin') {
      return { installed, error: '内置技能无需安装，也不能被市场版本覆盖' }
    }

    if (installed && (!version || compareVersions(version, installed.version) <= 0)) {
      return { installed, error: `技能 ${name} 已安装` }
    }

    return { installed, error: '' }
  },

  async installMarketSkill(name) {
    try {
      const bundled = await this._findMarketSkill(name)
      if (bundled) return await this._installBundledMarketSkill(bundled)

      const remote = await this._findRemoteMarketSkill(name)
      if (remote) return await this._installRemoteMarketSkill(remote)

      return { success: false, error: `扩展市场中不存在技能 ${name}` }
    } catch (error) {
      log.error('从扩展市场安装 Skill 失败:', error)
      return { success: false, error: error.message }
    }
  },

  async _installBundledMarketSkill({ definition, path: sourcePath }) {
    const check = this._checkMarketInstall(definition.name, definition.version)
    if (check.error) return { success: false, error: check.error }

    const userSkillsPath = getUserSkillsPath()
    const targetPath = path.join(userSkillsPath, definition.name)

    if (!isPathWithinBase(targetPath, userSkillsPath)) {
      return { success: false, error: t('扩展目录无效，已拒绝安装') }
    }
    if (check.installed && !isPathWithinBase(check.installed.path, userSkillsPath)) {
      return { success: false, error: t('已安装扩展目录异常，已拒绝覆盖') }
    }

    if (check.installed) {
      await this._removeDir(check.installed.path)
      this.skills.delete(definition.name)
    } else if (fs.existsSync(targetPath)) {
      await this._removeDir(targetPath)
    }

    await this._copyDir(sourcePath, targetPath)
    await this._loadSkill(targetPath, 'user')

    log.info(`从扩展目录安装 Skill: ${definition.name}@${definition.version}`)
    return {
      success: true,
      name: definition.name,
      version: definition.version,
      updated: Boolean(check.installed)
    }
  },

  async _findRemoteMarketSkill(name) {
    const normalized = normalizeSkillName(name)
    if (!normalized) return null

    const cached = this.remoteMarket.find((skill) => skill.name === normalized)
    if (cached) return cached

    try {
      const results = await searchClawHubSkills(normalized, {
        limit: 10,
        base: getClawhubBase(getConfig().network?.market_sources)
      })
      const found = results.find((skill) => skill.name === normalized) || results.find((skill) => skill.slug === name)
      if (!found) return null

      if (!this.remoteMarket.some((skill) => skill.name === found.name)) {
        this.remoteMarket = [...this.remoteMarket, found]
      }
      return found
    } catch (error) {
      log.warn(`搜索 ClawHub 技能 ${name} 失败:`, error.message)
      return null
    }
  },

  async _installRemoteMarketSkill(entry) {
    const name = normalizeSkillName(entry.name || entry.slug)
    if (!name) return { success: false, error: '在线扩展名称无效' }

    const detail = await fetchClawHubSkillDetail({
      ownerHandle: entry.ownerHandle,
      slug: entry.slug,
      base: getClawhubBase(getConfig().network?.market_sources)
    })
    const version = detail.version || entry.version || '1.0.0'
    const check = this._checkMarketInstall(name, detail.version || entry.version)
    if (check.error) return { success: false, error: check.error }

    const promptBody = (detail.body || '').trim()
    if (!promptBody) {
      return { success: false, error: '在线扩展缺少技能内容，无法安装' }
    }

    const definition = {
      name,
      version,
      description: detail.summary || entry.description || '来自 ClawHub 的社区技能',
      author: entry.ownerHandle || detail.ownerHandle,
      category: detail.category || entry.category || 'general',
      tags: (detail.topics.length ? detail.topics : entry.tags).slice(0, 6),
      parameters: {
        type: 'object',
        properties: {
          request: { type: 'string', description: '交给该技能处理的具体需求或上下文' }
        },
        required: ['request']
      },
      promptTemplate: 'prompt.txt',
      examples: [],
      source: {
        type: 'clawhub',
        owner: entry.ownerHandle,
        slug: entry.slug,
        url: entry.sourceUrl || detail.sourceUrl,
        license: entry.license || ''
      },
      changelog: entry.changelog || ''
    }

    const userSkillsPath = getUserSkillsPath()
    const targetPath = path.join(userSkillsPath, name)

    if (!isPathWithinBase(targetPath, userSkillsPath)) {
      return { success: false, error: t('扩展目录无效，已拒绝安装') }
    }
    if (check.installed && !isPathWithinBase(check.installed.path, userSkillsPath)) {
      return { success: false, error: t('已安装扩展目录异常，已拒绝覆盖') }
    }

    await fs.promises.mkdir(userSkillsPath, { recursive: true })
    const tempPath = path.join(userSkillsPath, `.install-${name}-${Date.now()}`)

    try {
      await fs.promises.mkdir(tempPath, { recursive: true })
      await fs.promises.writeFile(path.join(tempPath, 'skill.json'), JSON.stringify(definition, null, 2), 'utf8')
      await fs.promises.writeFile(
        path.join(tempPath, 'prompt.txt'),
        `${promptBody}\n\n---\n\n用户需求：\n{{request}}\n`,
        'utf8'
      )

      if (check.installed) {
        await this._removeDir(check.installed.path)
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

    log.info(`从 ClawHub 安装 Skill: ${name}@${version}`)
    return {
      success: true,
      name,
      version,
      updated: Boolean(check.installed),
      source: 'clawhub'
    }
  }
}
