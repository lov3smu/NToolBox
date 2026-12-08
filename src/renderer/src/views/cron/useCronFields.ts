import { computed, onMounted, reactive, ref } from 'vue'
import { useToast } from '@/composables'
import { t } from '@/i18n'
import { MONTH_ALIASES, WEEK_ALIASES, parseValueToken } from './cronUtils'
import { useCronSchedule } from './useCronSchedule'

// 字段设置：规则类型、取值表单，以及由表单生成/反解析 Cron 表达式
export function useCronFields() {
  const { showSuccess, showError, showWarning } = useToast()

  const FIELD_CONFIG = {
    second: {
      min: 0,
      max: 59,
      get name() {
        return t('秒')
      }
    },
    minute: {
      min: 0,
      max: 59,
      get name() {
        return t('分')
      }
    },
    hour: {
      min: 0,
      max: 23,
      get name() {
        return t('时')
      }
    },
    day: {
      min: 1,
      max: 31,
      get name() {
        return t('日')
      }
    },
    month: {
      min: 1,
      max: 12,
      get name() {
        return t('月')
      }
    },
    week: {
      min: 0,
      max: 6,
      get name() {
        return t('周')
      },
      names: [t('周日'), t('周一'), t('周二'), t('周三'), t('周四'), t('周五'), t('周六')]
    },
    year: {
      min: 2024,
      max: 2100,
      get name() {
        return t('年')
      }
    }
  }

  const FIELD_UNITS = {
    get second() {
      return t('秒')
    },
    get minute() {
      return t('分钟')
    },
    get hour() {
      return t('小时')
    },
    get day() {
      return t('日')
    },
    get month() {
      return t('月')
    },
    get week() {
      return t('周')
    },
    get year() {
      return t('年')
    }
  }

  const MONTH_NAMES = [
    '',
    t('一月'),
    t('二月'),
    t('三月'),
    t('四月'),
    t('五月'),
    t('六月'),
    t('七月'),
    t('八月'),
    t('九月'),
    t('十月'),
    t('十一月'),
    t('十二月')
  ]

  const weekDays = [
    {
      value: '1',
      get label() {
        return t('周一')
      }
    },
    {
      value: '2',
      get label() {
        return t('周二')
      }
    },
    {
      value: '3',
      get label() {
        return t('周三')
      }
    },
    {
      value: '4',
      get label() {
        return t('周四')
      }
    },
    {
      value: '5',
      get label() {
        return t('周五')
      }
    },
    {
      value: '6',
      get label() {
        return t('周六')
      }
    },
    {
      value: '0',
      get label() {
        return t('周日')
      }
    }
  ]

  const weekDayOptions = computed(() => weekDays.map((day) => ({ value: day.value, label: day.label })))
  const weekNthOptions = ['1', '2', '3', '4', '5']

  const tabs = [
    {
      key: 'second',
      get label() {
        return t('秒')
      }
    },
    {
      key: 'minute',
      get label() {
        return t('分钟')
      }
    },
    {
      key: 'hour',
      get label() {
        return t('小时')
      }
    },
    {
      key: 'day',
      get label() {
        return t('日')
      }
    },
    {
      key: 'month',
      get label() {
        return t('月')
      }
    },
    {
      key: 'week',
      get label() {
        return t('周')
      }
    },
    {
      key: 'year',
      get label() {
        return t('年')
      }
    }
  ]

  const {
    cronExpression,
    expressionDesc,
    scheduleList,
    fieldTags,
    analyzeExpression,
    getExpressionDescription,
    updateScheduleList
  } = useCronSchedule({
    fieldConfig: FIELD_CONFIG,
    fieldUnits: FIELD_UNITS,
    monthNames: MONTH_NAMES
  })

  const activeTab = ref('second')

  const fieldTypes = reactive({
    second: 'every',
    minute: 'every',
    hour: 'every',
    day: 'every',
    month: 'every',
    week: 'notSpecify',
    year: 'notSpecify'
  })

  const cronStructure = computed(() =>
    [
      t('┌──────────── [可选] 秒 (0 - 59)'),
      t('│ ┌────────── 分钟 (0 - 59)'),
      t('│ │ ┌──────── 小时 (0 - 23)'),
      t('│ │ │ ┌────── 天数 (1 - 31)'),
      t('│ │ │ │ ┌──── 月份 (1 - 12)'),
      t('│ │ │ │ │ ┌── 星期 (0 - 6, 星期天=0)'),
      '│ │ │ │ │ │',
      t('* * * * * * *  命令')
    ].join('\n')
  )

  const currentFieldType = computed({
    get: () => fieldTypes[activeTab.value],
    set: (val) => {
      fieldTypes[activeTab.value] = val
      if (activeTab.value === 'day' && val !== 'notSpecify' && val !== 'every') {
        fieldTypes.week = 'notSpecify'
      }
      if (activeTab.value === 'week' && val !== 'notSpecify' && val !== 'every') {
        fieldTypes.day = 'notSpecify'
      }
      generateExpression()
    }
  })

  const typeOptions = computed(() => {
    const tab = activeTab.value
    const options: any[] = []

    if (tab !== 'week' && tab !== 'day') {
      options.push({ key: 'every', value: 'every', label: t('每{unit}', { unit: getFieldTitle(tab) }) })
    }
    if (tab === 'week' || tab === 'year' || tab === 'day') {
      options.push({ key: 'notSpecify', value: 'notSpecify', label: t('不指定') })
    }
    if (tab === 'day') {
      options.push({ key: 'every-day', value: 'every', label: t('每日') })
    }
    if (tab !== 'year') {
      options.push({ key: 'range', value: 'range', label: t('周期') })
    }
    if (tab !== 'week' && tab !== 'year') {
      options.push({ key: 'interval', value: 'interval', label: t('循环') })
    }

    options.push({ key: 'specific', value: 'specific', label: t('指定') })

    if (tab === 'day') {
      options.push({ key: 'workDay', value: 'workDay', label: t('工作日') })
      options.push({ key: 'lastDay', value: 'lastDay', label: t('最后一天') })
    }
    if (tab === 'week') {
      options.push({ key: 'nth', value: 'nth', label: t('第几个星期几') })
      options.push({ key: 'last', value: 'last', label: t('最后一个星期几') })
    }

    return options
  })

  const needsConfig = computed(() =>
    ['range', 'interval', 'specific', 'workDay', 'nth', 'last'].includes(currentFieldType.value)
  )

  const rangeValues = reactive({
    second: { from: 1, to: 2 },
    minute: { from: 1, to: 2 },
    hour: { from: 0, to: 2 },
    day: { from: 1, to: 2 },
    month: { from: 1, to: 2 },
    year: { from: 2024, to: 2030 }
  })

  const intervalValues = reactive({
    second: { start: 0, step: 1 },
    minute: { start: 0, step: 1 },
    hour: { start: 0, step: 1 },
    day: { start: 1, step: 1 },
    month: { start: 1, step: 1 }
  })

  const specificValues = reactive({
    second: [],
    minute: [],
    hour: [],
    day: [],
    month: [],
    week: []
  })

  const workDayValue = ref(1)
  const weekRangeFrom = ref('1')
  const weekRangeTo = ref('5')
  const weekNth = ref('1')
  const weekNthDay = ref('1')
  const weekLastDay = ref('1')
  const yearSpecificInput = ref('')

  const helpOpen = ref(false)

  function getFieldTitle(field) {
    const titles = {
      get second() {
        return t('秒')
      },
      get minute() {
        return t('分钟')
      },
      get hour() {
        return t('小时')
      },
      get day() {
        return t('日')
      },
      get month() {
        return t('月')
      },
      get week() {
        return t('周')
      },
      get year() {
        return t('年')
      }
    }
    return titles[field] ? t(titles[field]) : ''
  }

  function getFieldHint(field) {
    const hints = {
      get second() {
        return t('允许的通配符 [, - * /]')
      },
      get minute() {
        return t('允许的通配符 [, - * /]')
      },
      get hour() {
        return t('允许的通配符 [, - * /]')
      },
      get day() {
        return t('允许的通配符 [, - * / L W]')
      },
      get month() {
        return t('允许的通配符 [, - * /]')
      },
      get week() {
        return t('允许的通配符 [, - * / L #]')
      },
      get year() {
        return t('允许的通配符 [, - * /]')
      }
    }
    return hints[field] ? t(hints[field]) : ''
  }

  function toggleSpecific(field, value) {
    const index = specificValues[field].indexOf(value)
    if (index > -1) {
      specificValues[field].splice(index, 1)
    } else {
      specificValues[field].push(value)
    }
    generateExpression()
  }

  function clampNumber(value, min, max, fallback) {
    const number = Number(value)
    if (!Number.isFinite(number)) return fallback
    return Math.min(Math.max(Math.trunc(number), min), max)
  }

  function generateDayWeekParts() {
    const dayFree = fieldTypes.day === 'every' || fieldTypes.day === 'notSpecify'
    const weekFree = fieldTypes.week === 'notSpecify' || fieldTypes.week === 'every'

    if (!dayFree) return { day: generateFieldExpr('day'), week: '?' }
    if (!weekFree) return { day: '?', week: generateFieldExpr('week') }
    return { day: '*', week: '?' }
  }

  function generateExpression() {
    expressionDesc.value = getExpressionDescription(cronExpression.value)
    const dayWeek = generateDayWeekParts()
    const parts = [
      generateFieldExpr('second'),
      generateFieldExpr('minute'),
      generateFieldExpr('hour'),
      dayWeek.day,
      generateFieldExpr('month'),
      dayWeek.week
    ]

    const yearExpr = generateFieldExpr('year')
    if (yearExpr) parts.push(yearExpr)

    cronExpression.value = parts.join(' ')
    expressionDesc.value = getExpressionDescription(cronExpression.value)
    updateScheduleList()
  }

  function generateFieldExpr(field) {
    const config = FIELD_CONFIG[field]
    const type = fieldTypes[field]

    switch (type) {
      case 'every':
        return field === 'year' ? '' : '*'
      case 'notSpecify':
        return field === 'year' ? '' : '?'
      case 'range': {
        if (field === 'week') {
          const from = clampNumber(Number(weekRangeFrom.value), 0, 6, 1)
          const to = clampNumber(Number(weekRangeTo.value), 0, 6, 5)
          return from <= to ? `${from}-${to}` : `${to}-${from}`
        }
        const from = clampNumber(rangeValues[field].from, config.min, config.max, config.min)
        const to = clampNumber(rangeValues[field].to, config.min, config.max, config.max)
        return from <= to ? `${from}-${to}` : `${to}-${from}`
      }
      case 'interval': {
        if (field === 'year' || !intervalValues[field]) return '*'
        const start = clampNumber(intervalValues[field].start, config.min, config.max, config.min)
        const step = clampNumber(intervalValues[field].step, 1, config.max, 1)
        return `${start}/${step}`
      }
      case 'specific': {
        if (field === 'year') return yearSpecificInput.value.trim()
        const values = [...new Set((specificValues as any)[field] as number[])].filter(
          (value) => Number.isFinite(value) && value >= config.min && value <= config.max
        )
        if (values.length === 0) return '*'
        if (values.length === config.max - config.min + 1) return '*'
        return values.sort((a, b) => a - b).join(',')
      }
      case 'workDay':
        return `${clampNumber(workDayValue.value, 1, 31, 1)}W`
      case 'lastDay':
        return 'L'
      case 'nth':
        return `${clampNumber(weekNthDay.value, 0, 6, 1)}#${clampNumber(weekNth.value, 1, 5, 1)}`
      case 'last':
        return `${clampNumber(weekLastDay.value, 0, 6, 1)}L`
      default:
        return field === 'year' ? '' : '*'
    }
  }

  function parseExpression() {
    const expression = cronExpression.value.trim()
    if (!expression) {
      showWarning(t('请输入表达式'))
      return
    }

    const analysis = analyzeExpression(expression)
    if (!analysis.valid) {
      expressionDesc.value = t('表达式错误：{error}', { error: analysis.error })
      scheduleList.value = []
      showError(t('表达式格式错误：{error}', { error: analysis.error }))
      return
    }

    const fieldsToParse = ['second', 'minute', 'hour', 'day', 'month', 'week']
    if (analysis.parts.length === 7) fieldsToParse.push('year')

    const fullyParsed = fieldsToParse.every((field, index) => parseFieldExpression(field, analysis.parts[index]))

    expressionDesc.value = getExpressionDescription(cronExpression.value)
    updateScheduleList()
    if (fullyParsed) {
      showSuccess(t('表达式已反解析'))
    } else {
      showWarning(t('部分字段无法完整映射到表单，请以表达式为准'))
    }
  }

  function parseFieldExpression(field, expr) {
    const value = String(expr || '').trim()
    const upper = value.toUpperCase()

    if (upper === '*' || upper === '') {
      setFieldTypeValue(field, 'every')
      return true
    }

    if (upper === '?') {
      if (field !== 'day' && field !== 'week') return false
      setFieldTypeValue(field, 'notSpecify')
      return true
    }

    if (field === 'day') {
      if (upper === 'L') {
        setFieldTypeValue(field, 'lastDay')
        return true
      }
      const workday = /^(\d{1,2})W$/.exec(upper)
      if (workday) {
        setFieldTypeValue(field, 'workDay')
        workDayValue.value = Number(workday[1])
        return true
      }
    }

    if (field === 'week') {
      const nthMatch = /^([A-Z]{3}|\d)#([1-5])$/.exec(upper)
      if (nthMatch) {
        const day = parseValueToken(nthMatch[1], WEEK_ALIASES)
        if (day == null) return false
        setFieldTypeValue(field, 'nth')
        weekNthDay.value = String(day)
        weekNth.value = nthMatch[2]
        return true
      }
      const lastMatch = /^([A-Z]{3}|\d)L$/.exec(upper)
      if (lastMatch) {
        const day = parseValueToken(lastMatch[1], WEEK_ALIASES)
        if (day == null) return false
        setFieldTypeValue(field, 'last')
        weekLastDay.value = String(day)
        return true
      }
    }

    if (field === 'year') {
      setFieldTypeValue(field, 'specific')
      yearSpecificInput.value = value
      return true
    }

    if (upper.includes('/')) {
      const [startToken, stepToken] = upper.split('/')
      if (stepToken == null || !/^\d+$/.test(stepToken)) return false
      if (!intervalValues[field]) return false
      setFieldTypeValue(field, 'interval')
      intervalValues[field].start = startToken === '*' ? FIELD_CONFIG[field].min : Number(startToken)
      intervalValues[field].step = Number(stepToken)
      return true
    }

    if (upper.includes('-')) {
      const [fromToken, toToken] = upper.split('-')
      if (toToken == null) return false
      if (field === 'week') {
        const from = parseValueToken(fromToken, WEEK_ALIASES)
        const to = parseValueToken(toToken, WEEK_ALIASES)
        if (from == null || to == null) return false
        setFieldTypeValue(field, 'range')
        weekRangeFrom.value = String(from)
        weekRangeTo.value = String(to)
        return true
      }
      const aliases = field === 'month' ? MONTH_ALIASES : null
      const from = parseValueToken(fromToken, aliases)
      const to = parseValueToken(toToken, aliases)
      if (from == null || to == null || !rangeValues[field]) return false
      setFieldTypeValue(field, 'range')
      rangeValues[field].from = from
      rangeValues[field].to = to
      return true
    }

    const aliases = field === 'week' ? WEEK_ALIASES : field === 'month' ? MONTH_ALIASES : null
    const values = upper.split(',').map((token) => parseValueToken(token, aliases))
    if (values.some((item) => item == null)) return false

    setFieldTypeValue(field, 'specific')
    specificValues[field] = values
    return true
  }

  function setFieldTypeValue(field, type) {
    fieldTypes[field] = type
  }

  function onExpressionBlur() {
    expressionDesc.value = getExpressionDescription(cronExpression.value)
    updateScheduleList()
  }

  onMounted(() => {
    generateExpression()
  })

  return {
    FIELD_CONFIG,
    MONTH_NAMES,
    weekDays,
    weekDayOptions,
    weekNthOptions,
    tabs,
    activeTab,
    currentFieldType,
    typeOptions,
    needsConfig,
    rangeValues,
    intervalValues,
    specificValues,
    workDayValue,
    weekRangeFrom,
    weekRangeTo,
    weekNth,
    weekNthDay,
    weekLastDay,
    yearSpecificInput,
    helpOpen,
    cronExpression,
    expressionDesc,
    scheduleList,
    fieldTags,
    cronStructure,
    getFieldTitle,
    getFieldHint,
    toggleSpecific,
    generateExpression,
    parseExpression,
    onExpressionBlur
  }
}
