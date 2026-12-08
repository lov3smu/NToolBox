import { computed, ref } from 'vue'
import { formatDateTime } from '@/utils/format'
import { t } from '@/i18n'
import { MONTH_ALIASES, WEEK_ALIASES, parseValueToken } from './cronUtils'

// 表达式校验、中文描述与最近执行时间预览；字段元数据由 useCronFields 注入
export function useCronSchedule({ fieldConfig, fieldUnits, monthNames }) {
  const cronExpression = ref('* * * * * ?')
  const expressionDesc = ref('')
  const scheduleList = ref<any[]>([])

  const fieldTags = computed(() => {
    const parts = cronExpression.value.trim().split(/\s+/)
    return {
      second: parts[0] || '*',
      minute: parts[1] || '*',
      hour: parts[2] || '*',
      day: parts[3] || '*',
      month: parts[4] || '*',
      week: parts[5] || '?',
      year: parts[6] || ''
    }
  })

  function describeValue(field, value) {
    if (field === 'week') return t(fieldConfig.week.names[value]) || String(value)
    if (field === 'month') return t(monthNames[value]) || String(value)
    return String(value)
  }

  function describeField(field, expr) {
    const config = fieldConfig[field]

    if (expr === '*') return field === 'week' ? t('每天') : t('每{unit}', { unit: t(fieldUnits[field]) })
    if (expr === '?') return ''
    if (field === 'day' && expr === 'L') return t('最后一天')
    if (field === 'day' && /^\d{1,2}W$/i.test(expr)) return t('{day} 号最近的工作日', { day: expr.slice(0, -1) })
    if (field === 'week') {
      const nthMatch = /^([A-Z]{3}|\d)#([1-5])$/i.exec(expr)
      if (nthMatch) {
        const day = parseValueToken(nthMatch[1], WEEK_ALIASES)
        if (day != null) return t('第 {nth} 个{weekday}', { nth: nthMatch[2], weekday: t(fieldConfig.week.names[day]) })
      }
      const lastMatch = /^([A-Z]{3}|\d)L$/i.exec(expr)
      if (lastMatch) {
        const day = parseValueToken(lastMatch[1], WEEK_ALIASES)
        if (day != null) return t('最后一个{weekday}', { weekday: t(fieldConfig.week.names[day]) })
      }
    }

    if (expr.includes('/')) {
      const [start, step] = expr.split('/')
      return t('从 {start} 开始每 {step} {unit}执行一次', {
        start: start === '*' ? config.min : start,
        step,
        unit: t(fieldUnits[field])
      })
    }

    const aliases = field === 'week' ? WEEK_ALIASES : field === 'month' ? MONTH_ALIASES : null
    if (expr.includes('-')) {
      const [fromToken, toToken] = expr.split('-')
      const from = parseValueToken(fromToken, aliases)
      const to = parseValueToken(toToken, aliases)
      if (from == null || to == null) return expr
      return t('{from} 至 {to}', { from: describeValue(field, from), to: describeValue(field, to) })
    }

    if (expr.includes(',')) {
      const values = expr
        .split(',')
        .map((token) => parseValueToken(token, aliases))
        .filter((value) => value != null)
      return values.map((value) => describeValue(field, value)).join(t('、'))
    }

    const value = parseValueToken(expr, aliases)
    return value == null ? expr : describeValue(field, value)
  }

  function timePhrase(field, expr, suffix) {
    if (expr.includes('/')) return describeField(field, expr)
    return t('在 {value} {suffix}', { value: describeField(field, expr), suffix: t(suffix) })
  }

  function dayPhrase(expr) {
    const desc = describeField('day', expr)
    if (expr === 'L' || /W$/i.test(expr) || desc.endsWith(t('日'))) return desc
    return t('{day} 日', { day: desc })
  }

  function getExpressionDescription(expression) {
    const analysis = analyzeExpression(expression)
    if (!analysis.valid) return t('表达式错误：{error}', { error: analysis.error })

    const [second, minute, hour, day, month, week, year] = analysis.parts
    const descs: any[] = []

    if (hour !== '*') {
      descs.push(timePhrase('hour', hour, t('点')))
    } else if (minute === '*' && second === '*') {
      descs.push(t('每秒'))
    } else if (minute === '*') {
      descs.push(t('每分钟'))
    } else {
      descs.push(t('每小时'))
    }
    if (minute !== '*') descs.push(timePhrase('minute', minute, t('分')))
    if (second !== '*') descs.push(timePhrase('second', second, t('秒')))

    const dayActive = day !== '*' && day !== '?'
    const weekActive = week !== '*' && week !== '?'
    if (month !== '*') descs.push(t('在{month}', { month: describeField('month', month) }))
    if (year && year !== '*') {
      const yearDesc = describeField('year', year)
      descs.push(year.includes('/') ? t('在 {value}', { value: yearDesc }) : t('在 {year} 年', { year: yearDesc }))
    }
    if (dayActive) descs.push(t('在每月{day}', { day: dayPhrase(day) }))
    if (weekActive) descs.push(t('在每月{weekday}', { weekday: describeField('week', week) }))

    return t('{parts}执行', { parts: descs.join(t('，')) })
  }

  function updateScheduleList() {
    const expression = cronExpression.value.trim()
    if (!expression) {
      scheduleList.value = []
      return
    }

    try {
      const schedules = getNextExecutionTimes(expression, 5)
      const now = new Date()
      scheduleList.value = schedules.map((time) => ({
        time: formatDateTime(time),
        remaining: getTimeRemaining(now, time)
      }))
    } catch {
      scheduleList.value = []
    }
  }

  function parseNumericPart(part, min, max, aliases = null) {
    if (!part) return null

    const segments = part.split('/')
    if (segments.length > 2) return null

    let step = 1
    const base = segments[0]
    if (segments.length === 2) {
      if (!/^\d+$/.test(segments[1])) return null
      step = Number(segments[1])
      if (step < 1) return null
    }

    let start
    let end
    if (base === '*') {
      start = min
      end = max
    } else if (base.includes('-')) {
      const [fromToken, toToken, ...rest] = base.split('-')
      if (rest.length > 0) return null
      start = parseValueToken(fromToken, aliases)
      end = parseValueToken(toToken, aliases)
      if (start == null || end == null) return null
    } else {
      start = parseValueToken(base, aliases)
      if (start == null) return null
      end = step > 1 ? max : start
    }

    if (start < min || end > max || start > end) return null

    const values: any[] = []
    for (let value = start; value <= end; value += step) values.push(value)
    return values
  }

  function parseValueList(expr, min, max, aliases = null) {
    if (!expr) return null
    if (expr === '*') {
      const values: any[] = []
      for (let value = min; value <= max; value++) values.push(value)
      return values
    }

    const values = new Set<number>()
    for (const rawPart of expr.split(',')) {
      const part = rawPart.trim().toUpperCase()
      const parsed = parseNumericPart(part, min, max, aliases)
      if (!parsed) return null
      parsed.forEach((value) => values.add(value))
    }
    return [...values].sort((a, b) => a - b)
  }

  function lastDayOfMonth(date: Date) {
    return new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  }

  function nearestWeekday(target, date) {
    const lastDay = lastDayOfMonth(date)
    const day = Math.min(Math.max(target, 1), lastDay)
    const dayOfWeek = new Date(date.getFullYear(), date.getMonth(), day).getDay()
    if (dayOfWeek === 6) return day > 1 ? day - 1 : day + 2
    if (dayOfWeek === 0) return day < lastDay ? day + 1 : day - 2
    return day
  }

  function compileDayMatcher(expr) {
    if (!expr || expr === '*' || expr === '?') return { match: () => true }

    const matchers: any[] = []
    for (const rawPart of expr.split(',')) {
      const part = rawPart.trim().toUpperCase()
      if (!part) return null

      if (part === 'L') {
        matchers.push((date) => date.getDate() === lastDayOfMonth(date))
        continue
      }
      if (part === 'LW') {
        matchers.push((date) => date.getDate() === nearestWeekday(lastDayOfMonth(date), date))
        continue
      }
      const workday = /^(\d{1,2})W$/.exec(part)
      if (workday) {
        const target = Number(workday[1])
        if (target < 1 || target > 31) return null
        matchers.push((date) => date.getDate() === nearestWeekday(target, date))
        continue
      }
      if (part.includes('W')) return null

      const values = parseNumericPart(part, 1, 31)
      if (!values) return null
      matchers.push((date) => values.includes(date.getDate()))
    }

    return { match: (date) => matchers.some((fn) => fn(date)) }
  }

  function compileWeekMatcher(expr) {
    if (!expr || expr === '*' || expr === '?') return { match: () => true }

    const matchers: any[] = []
    for (const rawPart of expr.split(',')) {
      const part = rawPart.trim().toUpperCase()
      if (!part) return null

      const nthMatch = /^([A-Z]{3}|\d)#([1-5])$/.exec(part)
      if (nthMatch) {
        const day = parseValueToken(nthMatch[1], WEEK_ALIASES)
        if (day == null || day > 6) return null
        const nth = Number(nthMatch[2])
        matchers.push((date) => date.getDay() === day && Math.ceil(date.getDate() / 7) === nth)
        continue
      }
      const lastMatch = /^([A-Z]{3}|\d)L$/.exec(part)
      if (lastMatch) {
        const day = parseValueToken(lastMatch[1], WEEK_ALIASES)
        if (day == null || day > 6) return null
        matchers.push((date) => date.getDay() === day && date.getDate() + 7 > lastDayOfMonth(date))
        continue
      }

      const values = parseNumericPart(part, 0, 6, WEEK_ALIASES)
      if (!values) return null
      matchers.push((date) => values.includes(date.getDay()))
    }

    return { match: (date) => matchers.some((fn) => fn(date)) }
  }

  function analyzeExpression(expression) {
    const parts = String(expression || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
    if (parts.length < 6 || parts.length > 7) return { valid: false, error: t('应为 6 或 7 个字段') }

    const [second, minute, hour, day, month, week, year] = parts
    const secondSet = parseValueList(second, 0, 59)
    if (!secondSet) return { valid: false, error: t('秒字段无效') }
    const minuteSet = parseValueList(minute, 0, 59)
    if (!minuteSet) return { valid: false, error: t('分钟字段无效') }
    const hourSet = parseValueList(hour, 0, 23)
    if (!hourSet) return { valid: false, error: t('小时字段无效') }

    const dayMatcher = compileDayMatcher(day)
    if (!dayMatcher) return { valid: false, error: t('日字段无效') }
    const monthSet = parseValueList(month, 1, 12, MONTH_ALIASES)
    if (!monthSet) return { valid: false, error: t('月字段无效') }
    const weekMatcher = compileWeekMatcher(week)
    if (!weekMatcher) return { valid: false, error: t('周字段无效') }
    const yearSet = year ? parseValueList(year, 1970, 9999) : null
    if (year && !yearSet) return { valid: false, error: t('年字段无效') }

    return {
      valid: true,
      parts,
      secondSet,
      minuteSet,
      hourSet,
      monthSet,
      yearSet,
      dayMatcher,
      weekMatcher
    }
  }

  function getNextExecutionTimes(expression, count) {
    const analysis = analyzeExpression(expression)
    if (!analysis.valid) return []

    const { secondSet, minuteSet, hourSet, monthSet, yearSet, dayMatcher, weekMatcher } = analysis
    const results: any[] = []
    const maxYear = yearSet ? Math.max(...yearSet) : new Date().getFullYear() + 5
    const maxDate = new Date(maxYear, 11, 31, 23, 59, 59)
    let current = new Date()
    current.setMilliseconds(0)
    current.setSeconds(current.getSeconds() + 1)

    let iterations = 0
    while (results.length < count && current <= maxDate && iterations < 200000) {
      iterations++

      const year = current.getFullYear()
      if (yearSet && !yearSet.includes(year)) {
        const nextYear = yearSet.find((value) => value > year)
        if (nextYear == null) break
        current = new Date(nextYear, 0, 1, 0, 0, 0)
        continue
      }

      const month = current.getMonth()
      if (!monthSet.includes(month + 1)) {
        current = new Date(year, month + 1, 1, 0, 0, 0)
        continue
      }

      if (!dayMatcher.match(current) || !weekMatcher.match(current)) {
        current = new Date(year, month, current.getDate() + 1, 0, 0, 0)
        continue
      }

      if (!hourSet.includes(current.getHours())) {
        current = new Date(year, month, current.getDate(), current.getHours() + 1, 0, 0)
        continue
      }

      if (!minuteSet.includes(current.getMinutes())) {
        current = new Date(year, month, current.getDate(), current.getHours(), current.getMinutes() + 1, 0)
        continue
      }

      if (!secondSet.includes(current.getSeconds())) {
        current = new Date(current.getTime() + 1000)
        continue
      }

      results.push(new Date(current))
      current = new Date(current.getTime() + 1000)
    }

    return results
  }

  function getTimeRemaining(from, to) {
    const diff = to - from
    if (diff < 0) return t('已过期')

    const days = Math.floor(diff / (1000 * 60 * 60 * 24))
    const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60))
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60))
    const seconds = Math.floor((diff % (1000 * 60)) / 1000)

    const parts: any[] = []
    if (days > 0) parts.push(t('{count}天', { count: days }))
    if (hours > 0) parts.push(t('{count}时', { count: hours }))
    if (minutes > 0) parts.push(t('{count}分', { count: minutes }))
    if (seconds > 0 && parts.length < 2) parts.push(t('{count}秒', { count: seconds }))

    if (parts.length === 0) return t('即将执行')
    return t('{duration}后', { duration: parts.join('') })
  }

  return {
    cronExpression,
    expressionDesc,
    scheduleList,
    fieldTags,
    analyzeExpression,
    getExpressionDescription,
    updateScheduleList
  }
}
