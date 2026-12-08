// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import { fileMethods } from './helpers'
import { loadingMethods } from './loading'
import { listingMethods } from './listing'
import { executionMethods } from './execution'
import { lifecycleMethods } from './lifecycle'
import { marketMethods } from './market'

class SkillsManager {
  [key: string]: any
  [key: string]: any

  constructor() {
    this.skills = new Map<any, any>()
    this.loaded = false
    this.remoteMarket = []
    this.remoteMarketFetchedAt = 0
    this.remoteMarketError = ''
    this.remoteMarketLoading = null
  }
}

// 各职责模块以原型方法混合的方式拆出，方法实现与拆分前逐行一致
Object.assign(
  SkillsManager.prototype,
  loadingMethods,
  listingMethods,
  executionMethods,
  lifecycleMethods,
  marketMethods,
  fileMethods
)

export { SkillsManager }
