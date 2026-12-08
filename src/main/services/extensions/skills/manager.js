import { fileMethods } from './helpers.js'
import { loadingMethods } from './loading.js'
import { listingMethods } from './listing.js'
import { executionMethods } from './execution.js'
import { lifecycleMethods } from './lifecycle.js'
import { marketMethods } from './market.js'

class SkillsManager {
  constructor() {
    this.skills = new Map()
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
