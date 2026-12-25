/** 首页分组导航：锚点 id 与滚动位置 → 当前分组 */

export function groupAnchorId(index) {
  return `dash-group-${index}`
}

/**
 * 滚动位置 → 当前分组索引：取最后一个顶部已越过导航条的分组；
 * 未到达任何分组时返回 -1。滚动触底时直接高亮最后一个分组，
 * 避免末组因内容不足永远无法越过导航线。
 */
export function resolveActiveGroupIndex(tops, scrollTop, navOffset = 0, atBottom = false) {
  const list = Array.isArray(tops) ? tops : []
  const isValid = (top) => typeof top === 'number' && Number.isFinite(top)
  if (atBottom) {
    for (let index = list.length - 1; index >= 0; index -= 1) {
      if (isValid(list[index])) return index
    }
    return -1
  }
  const position = (Number(scrollTop) || 0) + (Number(navOffset) || 0)
  let active = -1
  for (let index = 0; index < list.length; index += 1) {
    if (isValid(list[index]) && list[index] <= position) active = index
  }
  return active
}
