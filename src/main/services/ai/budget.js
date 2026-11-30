import fs from 'fs'
import path from 'path'
import { log } from '../../utils'
import { getDataDir } from '../../utils/path'
import { writeFileAtomic } from '../../utils/atomicFile'
import { normalizeMonthlyBudget } from '../../../shared/aiCost.js'
import { getConfig } from '../config.js'

const FILE_NAME = 'ai-budget.json'
const WARN_RATIO = 0.8

let state = null
let loading = null

function isTestEnv() {
  return Boolean(process.env.VITEST)
}

function budgetPath() {
  return path.join(getDataDir(), FILE_NAME)
}

function monthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function normalizeState(raw) {
  const spent = Number(raw?.spentUSD)
  const warnLevel = Number(raw?.warnLevel)
  return {
    month: typeof raw?.month === 'string' ? raw.month : '',
    spentUSD: Number.isFinite(spent) && spent > 0 ? spent : 0,
    warnLevel: warnLevel === 80 || warnLevel === 100 ? warnLevel : 0
  }
}

async function loadState() {
  if (state) return state
  if (!loading) {
    loading = (async () => {
      try {
        state = normalizeState(JSON.parse(await fs.promises.readFile(budgetPath(), 'utf8')))
      } catch {
        state = { month: '', spentUSD: 0, warnLevel: 0 }
      }
      return state
    })()
  }
  return loading
}

function rollMonth(current) {
  const key = monthKey()
  return current.month === key ? current : { month: key, spentUSD: 0, warnLevel: 0 }
}

async function persist() {
  if (isTestEnv()) return
  try {
    await fs.promises.mkdir(getDataDir(), { recursive: true })
    await writeFileAtomic(budgetPath(), JSON.stringify(state, null, 2), 'utf8')
  } catch (error) {
    log.warn('保存 AI 成本记录失败:', error.message)
  }
}

function currentLimit() {
  try {
    return normalizeMonthlyBudget(getConfig()?.ai?.monthly_budget)
  } catch {
    return 0
  }
}

function buildStatus(current, limit) {
  const spentUSD = Math.round(current.spentUSD * 1000000) / 1000000
  const ratio = limit > 0 ? spentUSD / limit : 0
  const level = limit <= 0 ? 0 : spentUSD >= limit ? 100 : ratio >= WARN_RATIO ? 80 : 0
  return { month: current.month, spentUSD, limitUSD: limit, ratio, level }
}

export async function getBudgetStatus() {
  const current = rollMonth(await loadState())
  state = current
  return buildStatus(current, currentLimit())
}

export async function recordUsageCost(costUSD) {
  const amount = Number(costUSD)
  const current = rollMonth(await loadState())
  state = current
  if (!Number.isFinite(amount) || amount <= 0) return buildStatus(current, currentLimit())

  current.spentUSD += amount
  const status = buildStatus(current, currentLimit())
  let crossed = null
  if (status.level === 100 && current.warnLevel < 100) {
    crossed = 'exceeded'
    current.warnLevel = 100
  } else if (status.level === 80 && current.warnLevel < 80) {
    crossed = 'warning'
    current.warnLevel = 80
  }
  await persist()
  return { ...status, crossed }
}
