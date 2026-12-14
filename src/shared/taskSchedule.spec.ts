import { describe, expect, it } from 'vitest'
import {
  cronNextRun,
  cronPreviousRun,
  normalizeScheduledTask,
  normalizeScheduledTasks,
  parseCronExpression,
  scheduledTaskDue,
  scheduledTaskNextRun,
  scheduledTaskReady,
  scheduleActionLabel,
  scheduleModeLabel,
  SCHEDULE_LIMITS
} from './taskSchedule'

const HOUR = 60 * 60 * 1000

describe('taskSchedule', () => {
  it('normalizes defaults and clamps interval', () => {
    const task = normalizeScheduledTask({ name: '  每日检查  ', intervalMinutes: 1 })
    expect(task.name).toBe('每日检查')
    expect(task.action).toBe('http')
    expect(task.method).toBe('GET')
    expect(task.mode).toBe('interval')
    expect(task.intervalMinutes).toBe(SCHEDULE_LIMITS.intervalMin)
    expect(task.time).toBe('09:00')
    expect(task.enabled).toBe(true)
  })

  it('clamps strings and step count', () => {
    const steps = Array.from({ length: 20 }, () => ({ type: 'codec', mode: 'base64', direction: 'encode' }))
    const task = normalizeScheduledTask({
      name: 'x'.repeat(200),
      headers: 'h'.repeat(10000),
      body: 'b'.repeat(50000),
      input: 'i'.repeat(200000),
      steps
    })
    expect(task.name.length).toBe(SCHEDULE_LIMITS.nameLength)
    expect(task.headers.length).toBe(SCHEDULE_LIMITS.headersLength)
    expect(task.body.length).toBe(SCHEDULE_LIMITS.bodyLength)
    expect(task.input.length).toBe(SCHEDULE_LIMITS.inputLength)
    expect(task.steps.length).toBe(12)
  })

  it('drops tasks without id and caps total', () => {
    const tasks = normalizeScheduledTasks([
      { id: '', name: 'a' },
      { id: 't1', name: 'a' },
      { id: 't1', name: 'dup' },
      ...Array.from({ length: 30 }, (_, index) => ({ id: `t${index + 2}`, name: `n${index}` }))
    ])
    expect(tasks.length).toBe(SCHEDULE_LIMITS.max)
    expect(tasks[0].id).toBe('t1')
    expect(new Set(tasks.map((task) => task.id)).size).toBe(tasks.length)
  })

  it('labels schedule and action', () => {
    expect(scheduleModeLabel({ mode: 'interval', intervalMinutes: 30 })).toBe('每 30 分钟')
    expect(scheduleModeLabel({ mode: 'interval', intervalMinutes: 120 })).toBe('每 2 小时')
    expect(scheduleModeLabel({ mode: 'daily', time: '08:30' })).toBe('每天 08:30')
    expect(scheduleActionLabel({ action: 'recipe' })).toBe('运行 Recipe')
  })

  it('only considers ready and due tasks', () => {
    const now = Date.now()
    const httpTask = normalizeScheduledTask({
      id: 't1',
      action: 'http',
      url: '',
      createdAt: now - 2 * HOUR,
      intervalMinutes: 60
    })
    expect(scheduledTaskReady(httpTask)).toBe(false)
    expect(scheduledTaskDue(httpTask, now)).toBe(false)

    const ready = normalizeScheduledTask({
      id: 't1',
      action: 'http',
      url: 'https://example.com',
      createdAt: now - 2 * HOUR,
      intervalMinutes: 60
    })
    expect(scheduledTaskDue(ready, now)).toBe(true)
    expect(scheduledTaskNextRun(ready, now)).toBe(ready.createdAt + 60 * 60 * 1000)

    const disabled = normalizeScheduledTask({ ...ready, enabled: false })
    expect(scheduledTaskDue(disabled, now)).toBe(false)
    expect(scheduledTaskNextRun(disabled, now)).toBe(0)
  })

  it('requires a prompt for AI tasks and clamps it', () => {
    const empty = normalizeScheduledTask({ id: 'a1', action: 'ai', prompt: '   ' })
    expect(empty.action).toBe('ai')
    expect(empty.prompt).toBe('   ')
    expect(scheduledTaskReady(empty)).toBe(false)

    const ready = normalizeScheduledTask({ id: 'a1', action: 'ai', prompt: '总结今天的待办', input: '' })
    expect(scheduledTaskReady(ready)).toBe(true)
    expect(scheduleActionLabel(ready)).toBe('定时 AI 任务')

    const long = normalizeScheduledTask({ id: 'a1', action: 'ai', prompt: 'p'.repeat(10000) })
    expect(long.prompt.length).toBe(SCHEDULE_LIMITS.promptLength)
  })

  it('normalizes agent task fields and readiness', () => {
    const defaults = normalizeScheduledTask({ id: 'g1', action: 'agent', prompt: '检查工作区' })
    expect(defaults).toMatchObject({
      action: 'agent',
      prompt: '检查工作区',
      workspace: '',
      approvalPolicy: 'all',
      maxIterations: 10,
      timeoutMinutes: 10,
      retries: 0,
      useContext: true,
      saveStaging: true
    })
    expect(scheduledTaskReady(defaults)).toBe(true)
    expect(scheduleActionLabel(defaults)).toBe('后台 Agent 任务')

    const empty = normalizeScheduledTask({ id: 'g2', action: 'agent', prompt: '  ' })
    expect(scheduledTaskReady(empty)).toBe(false)

    const clamped = normalizeScheduledTask({
      id: 'g3',
      action: 'agent',
      prompt: 'x',
      workspace: '  /tmp/work  ',
      approvalPolicy: 'high-risk',
      maxIterations: 99,
      timeoutMinutes: 0,
      retries: 9,
      useContext: false,
      saveStaging: false
    })
    expect(clamped.workspace).toBe('/tmp/work')
    expect(clamped.approvalPolicy).toBe('high-risk')
    expect(clamped.maxIterations).toBe(30)
    expect(clamped.timeoutMinutes).toBe(1)
    expect(clamped.retries).toBe(3)
    expect(clamped.useContext).toBe(false)
    expect(clamped.saveStaging).toBe(false)
  })

  it('daily tasks wait for the next matching time', () => {
    const now = new Date(2026, 10, 26, 10, 0, 0).getTime()
    const task = normalizeScheduledTask({
      id: 'd1',
      action: 'clipboard-clear',
      mode: 'daily',
      time: '09:00',
      createdAt: new Date(2026, 10, 26, 8, 0, 0).getTime()
    })
    // 创建时间早于今天 09:00 且尚未运行 → 首次检查补跑一次
    expect(scheduledTaskDue(task, now)).toBe(true)
    // 今天 09:00 已经跑过 → 明天再说
    expect(scheduledTaskDue({ ...task, lastRunAt: new Date(2026, 10, 26, 9, 0, 1).getTime() }, now)).toBe(false)
    // 创建于 09:00 之后 → 等到明天
    const createdLater = normalizeScheduledTask({ ...task, createdAt: new Date(2026, 10, 26, 9, 30, 0).getTime() })
    expect(scheduledTaskDue(createdLater, now)).toBe(false)

    const next = scheduledTaskNextRun(createdLater, now)
    expect(new Date(next).getHours()).toBe(9)
    expect(next).toBeGreaterThan(now)
  })

  it('parses standard and quartz cron expressions', () => {
    const standard = parseCronExpression('0 9 * * *')
    expect(standard.ok).toBe(true)
    expect(standard.minutes.has(0)).toBe(true)
    expect(standard.hours.has(9)).toBe(true)

    const quartz = parseCronExpression('0 0 9 ? * MON-FRI')
    expect(quartz.ok).toBe(true)
    expect(quartz.daysOfWeek.has(1)).toBe(true)
    expect(quartz.daysOfWeek.has(6)).toBe(false)

    const yearly = parseCronExpression('0 0 9 1 1 ? 2027')
    expect(yearly.ok).toBe(true)
    expect(yearly.years.has(2027)).toBe(true)

    expect(parseCronExpression('0 9 * *').ok).toBe(false)
    expect(parseCronExpression('30 0 9 * * *').error).toContain('秒')
    expect(parseCronExpression('70 9 * * *').ok).toBe(false)
    expect(parseCronExpression('? 9 * * *').error).toContain('?')
    expect(parseCronExpression('0 9 ? * *').ok).toBe(true)
    expect(parseCronExpression('0 9 L * *').ok).toBe(false)
    expect(parseCronExpression('*/5 * * * *').ok).toBe(true)
    expect(parseCronExpression('0 9 * * 7').daysOfWeek.has(0)).toBe(true)
  })

  it('computes previous and next cron occurrences', () => {
    const now = new Date(2026, 10, 26, 10, 7, 30).getTime()
    expect(cronNextRun(parseCronExpression('0 9 * * *'), now)).toBe(new Date(2026, 10, 27, 9, 0, 0).getTime())
    expect(cronNextRun(parseCronExpression('*/15 * * * *'), now)).toBe(new Date(2026, 10, 26, 10, 15, 0).getTime())
    expect(cronPreviousRun(parseCronExpression('0 9 * * *'), now)).toBe(new Date(2026, 10, 26, 9, 0, 0).getTime())
    const friday = new Date(2026, 10, 27, 10, 0, 0).getTime()
    expect(cronNextRun(parseCronExpression('0 9 * * MON-FRI'), friday)).toBe(new Date(2026, 10, 30, 9, 0, 0).getTime())
  })

  it('cron tasks catch up once and wait after a run', () => {
    const nextDay = new Date(2026, 10, 26, 10, 0, 0).getTime()
    const task = normalizeScheduledTask({
      id: 'c1',
      action: 'clipboard-clear',
      mode: 'cron',
      cronExpression: '0 9 * * *',
      createdAt: new Date(2026, 10, 25, 8, 0, 0).getTime()
    })
    expect(task.mode).toBe('cron')
    expect(scheduledTaskReady(task)).toBe(true)
    // 应用关闭错过了 09:00 → 启动后补跑一次
    expect(scheduledTaskDue(task, nextDay)).toBe(true)
    expect(scheduledTaskDue({ ...task, lastRunAt: new Date(2026, 10, 26, 9, 0, 30).getTime() }, nextDay)).toBe(false)
    // 创建于计划点之后 → 等到下一次
    const createdLater = normalizeScheduledTask({ ...task, createdAt: new Date(2026, 10, 26, 9, 30, 0).getTime() })
    expect(scheduledTaskDue(createdLater, nextDay)).toBe(false)
    expect(scheduledTaskNextRun({ ...createdLater, enabled: true }, nextDay)).toBe(
      new Date(2026, 10, 27, 9, 0, 0).getTime()
    )
    // 无效表达式不视为可执行
    const invalid = normalizeScheduledTask({ ...task, cronExpression: 'oops' })
    expect(scheduledTaskReady(invalid)).toBe(false)
    expect(scheduleModeLabel(task)).toBe('Cron 0 9 * * *')
    expect(normalizeScheduledTask({ mode: 'cron', cronExpression: 'x'.repeat(200) }).cronExpression.length).toBe(
      SCHEDULE_LIMITS.cronLength
    )
  })
})
